import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  assertCanEditOccurrence,
  handleApiError,
} from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";
import {
  OCCURRENCE_TYPES,
  OCCURRENCE_STATUSES,
  OCCURRENCE_TYPE_LABELS,
} from "@/lib/constants";

const editOccurrenceSchema = z.object({
  type: z.enum(OCCURRENCE_TYPES),
  occurredAt: z.string().min(1, "Informe a data do registro."),
  description: z.string().trim().min(5, "A descrição deve ter pelo menos 5 caracteres."),
  additionalNotes: z.string().trim().optional().nullable(),
  status: z.enum(OCCURRENCE_STATUSES),
  editReason: z
    .string()
    .trim()
    .min(5, "Informe o motivo da correção (mínimo 5 caracteres) para manter o histórico auditável."),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;

    const existing = await prisma.occurrence.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, fullName: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Registro não encontrado." }, { status: 404 });
    }

    await assertCanEditOccurrence(user, existing);

    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = editOccurrenceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Verifique os campos da correção." },
        { status: 400 }
      );
    }

    const occurredDate = /^\d{4}-\d{2}-\d{2}$/.test(parsed.data.occurredAt)
      ? new Date(`${parsed.data.occurredAt}T12:00:00`)
      : new Date(parsed.data.occurredAt);

    if (Number.isNaN(occurredDate.getTime())) {
      return NextResponse.json({ error: "A data informada é inválida." }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.occurrenceRevision.create({
        data: {
          occurrenceId: existing.id,
          previousType: existing.type,
          previousOccurredAt: existing.occurredAt,
          previousDescription: existing.description,
          previousAdditionalNotes: existing.additionalNotes,
          previousStatus: existing.status,
          editReason: parsed.data.editReason,
          editedById: user.id,
        },
      });

      return tx.occurrence.update({
        where: { id: existing.id },
        data: {
          type: parsed.data.type,
          occurredAt: occurredDate,
          description: parsed.data.description,
          additionalNotes: parsed.data.additionalNotes || null,
          status: parsed.data.status,
          lastEditedById: user.id,
          lastEditedAt: new Date(),
          editCount: { increment: 1 },
        },
        include: {
          student: { select: { id: true, fullName: true, registrationNumber: true } },
          schoolClass: { select: { id: true, name: true } },
          author: { select: { id: true, name: true, role: true } },
          lastEditedBy: { select: { id: true, name: true } },
          revisions: {
            orderBy: { editedAt: "desc" },
            include: { editedBy: { select: { id: true, name: true } } },
          },
        },
      });
    });

    await recordAuditLog({
      actor: user,
      action: "OCCURRENCE_EDITED",
      entityType: "Occurrence",
      entityId: updated.id,
      studentId: existing.student.id,
      summary: `Corrigiu registro de ${OCCURRENCE_TYPE_LABELS[parsed.data.type].toLowerCase()} de ${existing.student.fullName}. Motivo: ${parsed.data.editReason}`,
    });

    return NextResponse.json({ occurrence: { ...updated, canEdit: true } });
  } catch (error) {
    return handleApiError(error);
  }
}
