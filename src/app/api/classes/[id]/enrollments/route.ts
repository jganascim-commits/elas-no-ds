import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

const addEnrollmentSchema = z.object({
  studentId: z.string().min(1, "Selecione o aluno."),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requirePermission(user, "classes.manage", "Apenas administradores podem adicionar alunos em turmas.");
    const { id: schoolClassId } = await context.params;

    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = addEnrollmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Selecione um aluno válido." }, { status: 400 });
    }

    const [schoolClass, student] = await Promise.all([
      prisma.schoolClass.findUnique({
        where: { id: schoolClassId },
        include: { assignments: { select: { subjectId: true } } },
      }),
      prisma.student.findUnique({ where: { id: parsed.data.studentId } }),
    ]);

    if (!schoolClass || !student) {
      return NextResponse.json({ error: "Turma ou aluno não encontrado." }, { status: 404 });
    }

    const existingActive = await prisma.enrollment.findFirst({
      where: {
        studentId: student.id,
        schoolClassId,
        status: "ATIVA",
      },
    });
    if (existingActive) {
      return NextResponse.json({ error: "Este aluno já está matriculado nesta turma." }, { status: 409 });
    }

    const enrollment = await prisma.$transaction(async (tx) => {
      // Encerra matrícula ativa anterior em outra turma preservando histórico
      await tx.enrollment.updateMany({
        where: {
          studentId: student.id,
          status: "ATIVA",
          schoolClassId: { not: schoolClassId },
        },
        data: {
          status: "TRANSFERIDA",
          endedAt: new Date(),
          endReason: `Transferido para ${schoolClass.name}.`,
        },
      });

      const created = await tx.enrollment.create({
        data: {
          studentId: student.id,
          schoolClassId,
          schoolYear: schoolClass.schoolYear,
          status: "ATIVA",
          createdById: user.id,
        },
      });

      const subjectIds = Array.from(new Set(schoolClass.assignments.map((a) => a.subjectId)));
      for (const subjectId of subjectIds) {
        const gradeExists = await tx.grade.findUnique({
          where: {
            studentId_schoolClassId_subjectId_schoolYear: {
              studentId: student.id,
              schoolClassId,
              subjectId,
              schoolYear: schoolClass.schoolYear,
            },
          },
        });
        if (!gradeExists) {
          await tx.grade.create({
            data: {
              studentId: student.id,
              schoolClassId,
              subjectId,
              schoolYear: schoolClass.schoolYear,
              finalSum: 0,
              annualAverage: 0,
              updatedById: user.id,
            },
          });
        }
      }

      return created;
    });

    await recordAuditLog({
      actor: user,
      action: "ENROLLMENT_ADDED",
      entityType: "Enrollment",
      entityId: enrollment.id,
      studentId: student.id,
      summary: `Adicionou ${student.fullName} à turma ${schoolClass.name}.`,
    });

    return NextResponse.json({ enrollment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
