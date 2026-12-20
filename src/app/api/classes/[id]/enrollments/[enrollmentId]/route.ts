import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

const removeEnrollmentSchema = z.object({
  endReason: z.string().trim().min(3, "Informe o motivo da remoção para preservar o histórico."),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; enrollmentId: string }> }
) {
  try {
    const user = await requireAuth();
    requirePermission(user, "classes.manage", "Apenas administradores podem remover alunos de turmas.");
    const { id: schoolClassId, enrollmentId } = await context.params;

    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = removeEnrollmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Informe o motivo da remoção." },
        { status: 400 }
      );
    }

    const enrollment = await prisma.enrollment.findFirst({
      where: { id: enrollmentId, schoolClassId },
      include: {
        student: { select: { id: true, fullName: true } },
        schoolClass: { select: { name: true } },
      },
    });

    if (!enrollment) {
      return NextResponse.json({ error: "Matrícula não encontrada nesta turma." }, { status: 404 });
    }

    const updated = await prisma.enrollment.update({
      where: { id: enrollment.id },
      data: {
        status: "REMOVIDA",
        endedAt: new Date(),
        endReason: parsed.data.endReason,
      },
    });

    await recordAuditLog({
      actor: user,
      action: "ENROLLMENT_REMOVED",
      entityType: "Enrollment",
      entityId: enrollment.id,
      studentId: enrollment.student.id,
      summary: `Removeu ${enrollment.student.fullName} da turma ${enrollment.schoolClass.name} (histórico preservado). Motivo: ${parsed.data.endReason}`,
    });

    return NextResponse.json({ enrollment: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
