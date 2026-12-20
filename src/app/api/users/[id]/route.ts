import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { verifyMutatingRequest } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";
import { USER_ROLES } from "@/lib/constants";

const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).optional(),
    role: z.enum(USER_ROLES).optional(),
    active: z.boolean().optional(),
    specialty: z.string().trim().optional().nullable(),
    phone: z.string().trim().optional().nullable(),
  })
  .strict();

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAuth();
    requirePermission(admin, "settings.manage");
    const body = await verifyMutatingRequest<Record<string, unknown>>(
      request,
      admin.integrityKey
    );

    if (
      body &&
      typeof body === "object" &&
      ("newPassword" in body || "password" in body || "passwordHash" in body)
    ) {
      return NextResponse.json(
        {
          error:
            "Alteração de senha e credenciais administrativas bloqueada por segurança.",
        },
        { status: 403 }
      );
    }

    const { id } = await context.params;

    const existing = await prisma.user.findUnique({
      where: { id },
      include: { teacherProfile: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    }

    if (existing.role === "ADMIN" && existing.email === "jp@colegio.edu.br") {
      return NextResponse.json(
        {
          error:
            "A conta administrativa principal (JP) está protegida contra alteração remota.",
        },
        { status: 403 }
      );
    }

    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400 }
      );
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
      },
      select: { id: true, name: true, email: true, role: true, active: true },
    });

    if (parsed.data.role === "PROFESSOR" && !existing.teacherProfile) {
      await prisma.teacher.create({
        data: {
          userId: id,
          registrationCode: `PROF-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
          specialty: parsed.data.specialty || "Docente",
          phone: parsed.data.phone || null,
          active: true,
        },
      });
    } else if (
      existing.teacherProfile &&
      (parsed.data.specialty !== undefined || parsed.data.phone !== undefined)
    ) {
      await prisma.teacher.update({
        where: { id: existing.teacherProfile.id },
        data: {
          ...(parsed.data.specialty !== undefined
            ? { specialty: parsed.data.specialty || "Docente" }
            : {}),
          ...(parsed.data.phone !== undefined
            ? { phone: parsed.data.phone || null }
            : {}),
        },
      });
    }

    await recordAuditLog({
      actor: admin,
      action: "USER_UPDATED",
      entityType: "User",
      entityId: updated.id,
      summary: `Atualizou o cadastro de ${updated.name} (ativo: ${updated.active ? "sim" : "não"}).`,
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
