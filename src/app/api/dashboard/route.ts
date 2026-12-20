import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, getAuthorizedClassIds, handleApiError } from "@/lib/auth";
import { getSchoolSettings } from "@/lib/settings";
import { getGradeStatusFromAverage, round2 } from "@/lib/grades";

export async function GET() {
  try {
    const user = await requireAuth();
    const settings = await getSchoolSettings();
    const allowedClassIds = getAuthorizedClassIds(user);

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const classWhere = allowedClassIds
      ? { active: true, id: { in: allowedClassIds } }
      : { active: true };

    const studentWhere = allowedClassIds
      ? {
          enrollments: {
            some: {
              status: "ATIVA",
              schoolClassId: { in: allowedClassIds },
            },
          },
        }
      : {};

    const occurrenceWhere = allowedClassIds
      ? {
          schoolClassId: { in: allowedClassIds },
          occurredAt: { gte: monthStart },
        }
      : {
          occurredAt: { gte: monthStart },
        };

    const pendingFollowUpWhere = allowedClassIds
      ? {
          enrollments: {
            some: {
              status: "ATIVA",
              schoolClassId: { in: allowedClassIds },
            },
          },
          OR: [
            { status: "EM_ACOMPANHAMENTO" },
            {
              occurrences: {
                some: {
                  status: { in: ["ABERTA", "EM_ACOMPANHAMENTO"] },
                },
              },
            },
          ],
        }
      : {
          OR: [
            { status: "EM_ACOMPANHAMENTO" },
            {
              occurrences: {
                some: {
                  status: { in: ["ABERTA", "EM_ACOMPANHAMENTO"] },
                },
              },
            },
          ],
        };

    const gradeWhere = allowedClassIds
      ? {
          schoolYear: settings.currentSchoolYear,
          schoolClassId: { in: allowedClassIds },
        }
      : {
          schoolYear: settings.currentSchoolYear,
        };

    const [
      totalStudents,
      totalClasses,
      occurrencesThisMonth,
      studentsPendingFollowUp,
      grades,
      studentsWithMetrics,
      classesList,
    ] = await Promise.all([
      prisma.student.count({ where: studentWhere }),
      prisma.schoolClass.count({ where: classWhere }),
      prisma.occurrence.count({ where: occurrenceWhere }),
      prisma.student.count({ where: pendingFollowUpWhere }),
      prisma.grade.findMany({
        where: gradeWhere,
        select: {
          trimester1: true,
          trimester2: true,
          trimester3: true,
          annualAverage: true,
          subject: {
            select: { id: true, name: true, code: true },
          },
        },
      }),
      prisma.student.findMany({
        where: studentWhere,
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          fullName: true,
          registrationNumber: true,
          enrollments: {
            where: { status: "ATIVA" },
            orderBy: { enrolledAt: "desc" },
            take: 1,
            select: {
              schoolClass: { select: { name: true } },
            },
          },
          grades: {
            where: { schoolYear: settings.currentSchoolYear },
            select: { annualAverage: true },
          },
          _count: {
            select: { occurrences: true },
          },
        },
      }),
      prisma.schoolClass.findMany({
        where: classWhere,
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          shift: true,
          _count: {
            select: {
              enrollments: { where: { status: "ATIVA" } },
            },
          },
        },
      }),
    ]);

    // Taxa de aprovação e média geral reais
    const totalGrades = grades.length;
    const approvedGradesCount = grades.filter(
      (g) => g.annualAverage >= settings.minPassingAverage
    ).length;
    const approvalRate =
      totalGrades > 0 ? Math.round((approvedGradesCount / totalGrades) * 100) : 0;
    const overallAverage =
      totalGrades > 0
        ? round2(grades.reduce((acc, g) => acc + g.annualAverage, 0) / totalGrades)
        : 0;

    // Média por disciplina
    const subjectBuckets = new Map<
      string,
      { subjectId: string; subjectName: string; subjectCode: string; sum: number; count: number }
    >();
    for (const g of grades) {
      const existing = subjectBuckets.get(g.subject.id) ?? {
        subjectId: g.subject.id,
        subjectName: g.subject.name,
        subjectCode: g.subject.code,
        sum: 0,
        count: 0,
      };
      existing.sum += g.annualAverage;
      existing.count += 1;
      subjectBuckets.set(g.subject.id, existing);
    }

    const subjectAverages = Array.from(subjectBuckets.values())
      .map((item) => ({
        subjectId: item.subjectId,
        subjectName: item.subjectName,
        subjectCode: item.subjectCode,
        average: item.count > 0 ? round2(item.sum / item.count) : 0,
        count: item.count,
      }))
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName, "pt-BR"));

    // Evolução nos 3 trimestres
    const computeTrimester = (key: "trimester1" | "trimester2" | "trimester3", label: string) => {
      const values = grades
        .map((g) => g[key])
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      if (values.length === 0) {
        return { label, average: 0, highest: 0 };
      }
      const sum = values.reduce((acc, v) => acc + v, 0);
      return {
        label,
        average: round2(sum / values.length),
        highest: round2(Math.max(...values)),
      };
    };

    const trimesterTrend = [
      computeTrimester("trimester1", "1º Trim."),
      computeTrimester("trimester2", "2º Trim."),
      computeTrimester("trimester3", "3º Trim."),
    ];

    // Desempenho individual dos alunos (ordenado dos que mais precisam de atenção para cima? Ou por nome/média)
    const studentPerformance = studentsWithMetrics.map((student) => {
      const gradeValues = student.grades.map((g) => g.annualAverage);
      const avg =
        gradeValues.length > 0
          ? round2(gradeValues.reduce((acc, v) => acc + v, 0) / gradeValues.length)
          : 0;
      return {
        id: student.id,
        fullName: student.fullName,
        registrationNumber: student.registrationNumber,
        className: student.enrollments[0]?.schoolClass.name ?? "Sem turma",
        overallAverage: avg,
        status: getGradeStatusFromAverage(avg, settings),
        occurrenceCount: student._count.occurrences,
      };
    });

    const classesSummary = classesList.map((cls) => ({
      id: cls.id,
      name: cls.name,
      shift: cls.shift,
      studentCount: cls._count.enrollments,
    }));

    return NextResponse.json({
      stats: {
        totalStudents,
        totalClasses,
        occurrencesThisMonth,
        studentsPendingFollowUp,
        approvalRate,
        overallAverage,
      },
      subjectAverages,
      trimesterTrend,
      studentPerformance,
      classesSummary,
      userProfile: {
        name: user.name,
        email: user.email,
        role: user.role,
        avatarInitials: user.avatarInitials,
        teacherSpecialty: user.teacherSpecialty,
      },
      settings: {
        schoolName: settings.schoolName,
        currentSchoolYear: settings.currentSchoolYear,
        minPassingAverage: settings.minPassingAverage,
        attentionMinAverage: settings.attentionMinAverage,
        maxTrimesterGrade: settings.maxTrimesterGrade,
      },
      scopeLabel:
        user.role === "PROFESSOR"
          ? "Indicadores das suas turmas vinculadas"
          : "Visão geral da instituição",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
