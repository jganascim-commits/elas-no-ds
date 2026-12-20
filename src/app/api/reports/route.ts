import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requirePermission,
  getAuthorizedClassIds,
  assertCanAccessClass,
  assertCanAccessStudent,
  sanitizeStudentForUser,
  handleApiError,
} from "@/lib/auth";
import { getSchoolSettings } from "@/lib/settings";
import {
  calculateTrimesterGrades,
  getGradeStatusFromAverage,
} from "@/lib/grades";
import { OCCURRENCE_TYPE_LABELS } from "@/lib/constants";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    requirePermission(user, "reports.read", "Você não possui permissão para gerar relatórios.");
    const settings = await getSchoolSettings();
    const allowedClassIds = getAuthorizedClassIds(user);

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type")?.trim() ?? "student-occurrences";
    const studentId = searchParams.get("studentId")?.trim() ?? "";
    const classId = searchParams.get("classId")?.trim() ?? "";
    const subjectId = searchParams.get("subjectId")?.trim() ?? "";
    const startDate = searchParams.get("startDate")?.trim() ?? "";
    const endDate = searchParams.get("endDate")?.trim() ?? "";

    if (classId && classId !== "ALL") {
      assertCanAccessClass(user, classId);
    }

    if (type === "student-occurrences") {
      if (!studentId) {
        return NextResponse.json({ error: "Selecione um aluno para gerar este relatório." }, { status: 400 });
      }
      await assertCanAccessStudent(user, studentId);
      const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
          enrollments: {
            where: { status: "ATIVA" },
            take: 1,
            include: { schoolClass: { select: { name: true } } },
          },
        },
      });
      if (!student) return NextResponse.json({ error: "Aluno não encontrado." }, { status: 404 });

      const occurrences = await prisma.occurrence.findMany({
        where: {
          studentId,
          ...(startDate || endDate
            ? {
                occurredAt: {
                  ...(startDate ? { gte: new Date(`${startDate}T00:00:00`) } : {}),
                  ...(endDate ? { lte: new Date(`${endDate}T23:59:59`) } : {}),
                },
              }
            : {}),
        },
        include: {
          author: { select: { name: true } },
          schoolClass: { select: { name: true } },
        },
        orderBy: { occurredAt: "desc" },
      });

      return NextResponse.json({
        type,
        settings,
        student: sanitizeStudentForUser(
          {
            id: student.id,
            fullName: student.fullName,
            registrationNumber: student.registrationNumber,
            className: student.enrollments[0]?.schoolClass.name ?? "Sem turma",
            guardianName: student.guardianName,
            guardianPhone: student.guardianPhone,
            guardianEmail: student.guardianEmail,
            address: student.address,
          },
          user,
          settings
        ),
        occurrences,
      });
    }

    if (type === "class-grades") {
      if (!classId || classId === "ALL") {
        return NextResponse.json({ error: "Selecione uma turma para gerar este relatório." }, { status: 400 });
      }
      const schoolClass = await prisma.schoolClass.findUnique({ where: { id: classId } });
      if (!schoolClass) return NextResponse.json({ error: "Turma não encontrada." }, { status: 404 });

      const grades = await prisma.grade.findMany({
        where: {
          schoolClassId: classId,
          schoolYear: settings.currentSchoolYear,
          ...(subjectId && subjectId !== "ALL" ? { subjectId } : {}),
        },
        include: {
          student: { select: { id: true, fullName: true, registrationNumber: true } },
          subject: { select: { id: true, name: true } },
        },
        orderBy: [{ subject: { name: "asc" } }, { student: { fullName: "asc" } }],
      });

      return NextResponse.json({
        type,
        settings,
        schoolClass,
        rows: grades.map((g) => {
          const calc = calculateTrimesterGrades(g.trimester1, g.trimester2, g.trimester3, settings);
          return {
            id: g.id,
            studentName: g.student.fullName,
            registrationNumber: g.student.registrationNumber,
            subjectName: g.subject.name,
            trimester1: g.trimester1,
            trimester2: g.trimester2,
            trimester3: g.trimester3,
            finalSum: calc.finalSum,
            annualAverage: calc.annualAverage,
            status: calc.status,
          };
        }),
      });
    }

    if (type === "below-target") {
      const grades = await prisma.grade.findMany({
        where: {
          schoolYear: settings.currentSchoolYear,
          ...(classId && classId !== "ALL"
            ? { schoolClassId: classId }
            : allowedClassIds
              ? { schoolClassId: { in: allowedClassIds } }
              : {}),
          ...(subjectId && subjectId !== "ALL" ? { subjectId } : {}),
        },
        include: {
          student: { select: { id: true, fullName: true, registrationNumber: true } },
          schoolClass: { select: { id: true, name: true } },
          subject: { select: { id: true, name: true } },
        },
        orderBy: [{ annualAverage: "asc" }, { student: { fullName: "asc" } }],
      });

      const belowTarget = grades
        .map((g) => {
          const calc = calculateTrimesterGrades(g.trimester1, g.trimester2, g.trimester3, settings);
          return {
            id: g.id,
            studentId: g.student.id,
            studentName: g.student.fullName,
            registrationNumber: g.student.registrationNumber,
            className: g.schoolClass.name,
            subjectName: g.subject.name,
            finalSum: calc.finalSum,
            annualAverage: calc.annualAverage,
            status: getGradeStatusFromAverage(calc.annualAverage, settings),
            pointsNeededForTarget: Math.max(
              0,
              Math.round((settings.minPassingAverage * 3 - calc.finalSum) * 100) / 100
            ),
          };
        })
        .filter((row) => row.annualAverage < settings.minPassingAverage);

      return NextResponse.json({ type, settings, rows: belowTarget });
    }

    if (type === "occurrences-by-period") {
      const where: Record<string, unknown> = {};
      if (classId && classId !== "ALL") {
        where.schoolClassId = classId;
      } else if (allowedClassIds) {
        where.schoolClassId = { in: allowedClassIds };
      }
      if (startDate || endDate) {
        where.occurredAt = {
          ...(startDate ? { gte: new Date(`${startDate}T00:00:00`) } : {}),
          ...(endDate ? { lte: new Date(`${endDate}T23:59:59`) } : {}),
        };
      }

      const occurrences = await prisma.occurrence.findMany({
        where,
        include: {
          student: { select: { fullName: true, registrationNumber: true } },
          schoolClass: { select: { name: true } },
          author: { select: { name: true } },
        },
        orderBy: { occurredAt: "desc" },
      });

      const grouped = new Map<string, number>();
      for (const occ of occurrences) {
        grouped.set(occ.type, (grouped.get(occ.type) ?? 0) + 1);
      }

      const summaryByType = Array.from(grouped.entries()).map(([occType, count]) => ({
        type: occType,
        label: OCCURRENCE_TYPE_LABELS[occType] ?? occType,
        count,
      }));

      return NextResponse.json({
        type,
        settings,
        total: occurrences.length,
        summaryByType,
        occurrences,
      });
    }

    if (type === "student-dossier") {
      if (!studentId) {
        return NextResponse.json({ error: "Selecione um aluno para gerar o histórico individual." }, { status: 400 });
      }
      await assertCanAccessStudent(user, studentId);

      const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
          enrollments: {
            orderBy: { enrolledAt: "desc" },
            include: { schoolClass: { select: { name: true, shift: true, schoolYear: true } } },
          },
          grades: {
            include: { subject: { select: { name: true } } },
            orderBy: { subject: { name: "asc" } },
          },
          occurrences: {
            orderBy: { occurredAt: "desc" },
            include: { author: { select: { name: true } } },
          },
        },
      });

      if (!student) return NextResponse.json({ error: "Aluno não encontrado." }, { status: 404 });

      return NextResponse.json({
        type,
        settings,
        student: sanitizeStudentForUser(
          {
            id: student.id,
            fullName: student.fullName,
            registrationNumber: student.registrationNumber,
            birthDate: student.birthDate,
            status: student.status,
            guardianName: student.guardianName,
            guardianPhone: student.guardianPhone,
            guardianEmail: student.guardianEmail,
            address: student.address,
            pedagogicalSummary: student.pedagogicalSummary,
            currentClass: student.enrollments.find((e) => e.status === "ATIVA")?.schoolClass.name ?? "Sem turma",
          },
          user,
          settings
        ),
        enrollments: student.enrollments,
        grades: student.grades.map((g) => {
          const calc = calculateTrimesterGrades(g.trimester1, g.trimester2, g.trimester3, settings);
          return {
            subjectName: g.subject.name,
            trimester1: g.trimester1,
            trimester2: g.trimester2,
            trimester3: g.trimester3,
            finalSum: calc.finalSum,
            annualAverage: calc.annualAverage,
            status: calc.status,
          };
        }),
        occurrences: student.occurrences,
      });
    }

    return NextResponse.json({ error: "Tipo de relatório desconhecido." }, { status: 400 });
  } catch (error) {
    return handleApiError(error);
  }
}
