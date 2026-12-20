import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

export async function GET() {
  try {
    const user = await requireAuth();
    requirePermission(user, "settings.manage", "Apenas administradores podem gerenciar permissões.");

    const [permissions, rolePermissions] = await Promise.all([
      prisma.permission.findMany({ orderBy: { code: "asc" } }),
      prisma.rolePermission.findMany({ include: { permission: true } }),
    ]);

    const matrix: Record<string, string[]> = {
      ADMIN: permissions.map((p) => p.code),
      COORDENACAO: rolePermissions
        .filter((rp) => rp.role === "COORDENACAO")
        .map((rp) => rp.permission.code),
      PROFESSOR: rolePermissions
        .filter((rp) => rp.role === "PROFESSOR")
        .map((rp) => rp.permission.code),
    };

    return NextResponse.json({ permissions, matrix });
  } catch (error) {
    return handleApiError(error);
  }
}

const updateRolePermsSchema = z.object({
  role: z.enum(["COORDENACAO", "PROFESSOR"]),
  permissionCodes: z.array(z.string()),
});

export async function PUT(request: NextRequest) {
  try {
    const admin = await requireAuth();
    requirePermission(admin, "settings.manage");
    const body = await verifyMutatingRequest(request, admin.integrityKey);
    const parsed = updateRolePermsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados de permissões inválidos." }, { status: 400 });
    }

    const validPermissions = await prisma.permission.findMany({
      where: { code: { in: parsed.data.permissionCodes } },
    });

    await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({
        where: { role: parsed.data.role },
      });
      for (const perm of validPermissions) {
        await tx.rolePermission.create({
          data: {
            role: parsed.data.role,
            permissionId: perm.id,
          },
        });
      }
    });

    await recordAuditLog({
      actor: admin,
      action: "PERMISSIONS_UPDATED",
      entityType: "RolePermission",
      entityId: parsed.data.role,
      summary: `Atualizou as permissões do perfil ${parsed.data.role === "COORDENACAO" ? "Coordenação" : "Professor"}.`,
    });

    return NextResponse.json({ ok: true, count: validPermissions.length });
  } catch (error) {
    return handleApiError(error);
  }
}
