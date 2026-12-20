import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

const assignmentSchema = z.object({
  teacherId: z.string().min(1, "Selecione o professor."),
  subjectId: z.string().min(1, "Selecione a disciplina."),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requirePermission(user, "classes.manage");
    const { id: schoolClassId } = await context.params;
    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = assignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Selecione professor e disciplina." }, { status: 400 });
    }

    const [schoolClass, teacher, subject] = await Promise.all([
      prisma.schoolClass.findUnique({ where: { id: schoolClassId } }),
      prisma.teacher.findUnique({
        where: { id: parsed.data.teacherId },
        include: { user: { select: { name: true } } },
      }),
      prisma.subject.findUnique({ where: { id: parsed.data.subjectId } }),
    ]);

    if (!schoolClass || !teacher || !subject) {
      return NextResponse.json({ error: "Dados de vínculo não encontrados." }, { status: 404 });
    }

    const existing = await prisma.teachingAssignment.findFirst({
      where: {
        teacherId: teacher.id,
        schoolClassId,
        subjectId: subject.id,
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Este professor já está vinculado a esta disciplina nesta turma." },
        { status: 409 }
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const assignment = await tx.teachingAssignment.create({
        data: {
          teacherId: teacher.id,
          schoolClassId,
          subjectId: subject.id,
        },
      });

      const activeEnrollments = await tx.enrollment.findMany({
        where: { schoolClassId, status: "ATIVA" },
        select: { studentId: true },
      });

      for (const e of activeEnrollments) {
        const gradeExists = await tx.grade.findUnique({
          where: {
            studentId_schoolClassId_subjectId_schoolYear: {
              studentId: e.studentId,
              schoolClassId,
              subjectId: subject.id,
              schoolYear: schoolClass.schoolYear,
            },
          },
        });
        if (!gradeExists) {
          await tx.grade.create({
            data: {
              studentId: e.studentId,
              schoolClassId,
              subjectId: subject.id,
              schoolYear: schoolClass.schoolYear,
              finalSum: 0,
              annualAverage: 0,
              updatedById: user.id,
            },
          });
        }
      }

      return assignment;
    });

    await recordAuditLog({
      actor: user,
      action: "ASSIGNMENT_CREATED",
      entityType: "SchoolClass",
      entityId: schoolClassId,
      summary: `Vinculou ${teacher.user.name} (${subject.name}) à turma ${schoolClass.name}.`,
    });

    return NextResponse.json({ assignment: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
