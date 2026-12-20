import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requirePermission,
  assertCanAccessClass,
  handleApiError,
} from "@/lib/auth";
import { getSchoolSettings } from "@/lib/settings";
import { getGradeStatusFromAverage, round2 } from "@/lib/grades";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";
import { SHIFTS } from "@/lib/constants";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requirePermission(user, "classes.read");
    const { id } = await context.params;
    assertCanAccessClass(user, id);

    const settings = await getSchoolSettings();

    const schoolClass = await prisma.schoolClass.findUnique({
      where: { id },
      include: {
        assignments: {
          include: {
            teacher: {
              include: {
                user: { select: { id: true, name: true, email: true, avatarInitials: true } },
              },
            },
            subject: { select: { id: true, name: true, code: true } },
          },
          orderBy: { subject: { name: "asc" } },
        },
        enrollments: {
          where: { status: "ATIVA" },
          include: {
            student: {
              include: {
                grades: {
                  where: { schoolClassId: id },
                  select: { annualAverage: true },
                },
                _count: {
                  select: {
                    occurrences: {
                      where: { schoolClassId: id },
                    },
                  },
                },
              },
            },
          },
          orderBy: { student: { fullName: "asc" } },
        },
      },
    });

    if (!schoolClass) {
      return NextResponse.json({ error: "Turma não encontrada." }, { status: 404 });
    }

    const students = schoolClass.enrollments.map((enrollment) => {
      const avgList = enrollment.student.grades.map((g) => g.annualAverage);
      const overallAverage =
        avgList.length > 0
          ? round2(avgList.reduce((acc, value) => acc + value, 0) / avgList.length)
          : null;

      return {
        enrollmentId: enrollment.id,
        enrolledAt: enrollment.enrolledAt,
        id: enrollment.student.id,
        fullName: enrollment.student.fullName,
        registrationNumber: enrollment.student.registrationNumber,
        status: enrollment.student.status,
        overallAverage,
        averageStatus:
          overallAverage !== null ? getGradeStatusFromAverage(overallAverage, settings) : null,
        occurrenceCount: enrollment.student._count.occurrences,
      };
    });

    // Alunos disponíveis para enturmação (apenas para Admin)
    const enrolledIds = students.map((s) => s.id);
    const availableStudents =
      user.role === "ADMIN"
        ? await prisma.student.findMany({
            where: {
              id: { notIn: enrolledIds.length > 0 ? enrolledIds : ["__none__"] },
              status: { in: ["ATIVO", "EM_ACOMPANHAMENTO"] },
            },
            select: { id: true, fullName: true, registrationNumber: true },
            orderBy: { fullName: "asc" },
          })
        : [];

    const allTeachers =
      user.role === "ADMIN"
        ? await prisma.teacher.findMany({
            where: { active: true },
            include: { user: { select: { name: true } } },
            orderBy: { user: { name: "asc" } },
          })
        : [];

    const allSubjects =
      user.role === "ADMIN"
        ? await prisma.subject.findMany({
            where: { active: true },
            orderBy: { name: "asc" },
          })
        : [];

    return NextResponse.json({
      schoolClass: {
        id: schoolClass.id,
        name: schoolClass.name,
        gradeLevel: schoolClass.gradeLevel,
        schoolYear: schoolClass.schoolYear,
        shift: schoolClass.shift,
        assignments: schoolClass.assignments.map((a) => ({
          id: a.id,
          teacherId: a.teacher.id,
          teacherName: a.teacher.user.name,
          teacherSpecialty: a.teacher.specialty,
          subjectId: a.subject.id,
          subjectName: a.subject.name,
          subjectCode: a.subject.code,
        })),
        students,
      },
      availableStudents,
      allTeachers: allTeachers.map((t) => ({ id: t.id, name: t.user.name, specialty: t.specialty })),
      allSubjects,
      settings: {
        minPassingAverage: settings.minPassingAverage,
        attentionMinAverage: settings.attentionMinAverage,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const updateClassSchema = z.object({
  name: z.string().trim().min(2).optional(),
  gradeLevel: z.string().trim().min(2).optional(),
  shift: z.enum(SHIFTS).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requirePermission(user, "classes.manage");
    const { id } = await context.params;
    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = updateClassSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados inválidos para atualizar a turma." }, { status: 400 });
    }

    const updated = await prisma.schoolClass.update({
      where: { id },
      data: parsed.data,
    });

    await recordAuditLog({
      actor: user,
      action: "CLASS_UPDATED",
      entityType: "SchoolClass",
      entityId: updated.id,
      summary: `Atualizou informações da turma ${updated.name}.`,
    });

    return NextResponse.json({ schoolClass: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
