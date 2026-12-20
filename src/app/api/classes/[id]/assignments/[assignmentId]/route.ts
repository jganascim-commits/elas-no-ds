import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  try {
    const user = await requireAuth();
    requirePermission(user, "classes.manage");
    await verifyMutatingRequest(request, user.integrityKey);
    const { id: schoolClassId, assignmentId } = await context.params;

    const assignment = await prisma.teachingAssignment.findFirst({
      where: { id: assignmentId, schoolClassId },
      include: {
        teacher: { include: { user: { select: { name: true } } } },
        subject: { select: { name: true } },
        schoolClass: { select: { name: true } },
      },
    });
    if (!assignment) {
      return NextResponse.json({ error: "Vínculo não encontrado." }, { status: 404 });
    }

    await prisma.teachingAssignment.delete({ where: { id: assignment.id } });

    await recordAuditLog({
      actor: user,
      action: "ASSIGNMENT_REMOVED",
      entityType: "SchoolClass",
      entityId: schoolClassId,
      summary: `Desvinculou ${assignment.teacher.user.name} (${assignment.subject.name}) da turma ${assignment.schoolClass.name}.`,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
