import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

const updateSubjectSchema = z.object({
  name: z.string().trim().min(2).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAuth();
    requirePermission(admin, "settings.manage");
    const { id } = await context.params;
    const body = await verifyMutatingRequest(request, admin.integrityKey);
    const parsed = updateSubjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    }

    const updated = await prisma.subject.update({
      where: { id },
      data: parsed.data,
    });

    await recordAuditLog({
      actor: admin,
      action: "SUBJECT_UPDATED",
      entityType: "Subject",
      entityId: updated.id,
      summary: `Atualizou a disciplina ${updated.name}.`,
    });

    return NextResponse.json({ subject: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
