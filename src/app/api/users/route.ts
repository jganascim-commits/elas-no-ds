import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { getInitials } from "@/lib/formatters";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";
import { USER_ROLES } from "@/lib/constants";

export async function GET() {
  try {
    const user = await requireAuth();
    requirePermission(user, "settings.manage", "Apenas administradores podem gerenciar usuários.");

    const users = await prisma.user.findMany({
      orderBy: [{ role: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        avatarInitials: true,
        createdAt: true,
        teacherProfile: {
          select: {
            id: true,
            registrationCode: true,
            specialty: true,
            phone: true,
            assignments: {
              include: {
                schoolClass: { select: { id: true, name: true } },
                subject: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ users });
  } catch (error) {
    return handleApiError(error);
  }
}

const createUserSchema = z.object({
  name: z.string().trim().min(3, "Informe o nome completo."),
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(6, "A senha deve ter pelo menos 6 caracteres."),
  role: z.enum(USER_ROLES),
  specialty: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
});

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAuth();
    requirePermission(admin, "settings.manage", "Apenas administradores podem cadastrar usuários.");

    const body = await verifyMutatingRequest(request, admin.integrityKey);
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados do usuário inválidos." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) {
      return NextResponse.json({ error: "Já existe um usuário cadastrado com este e-mail." }, { status: 409 });
    }

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: parsed.data.name,
          email,
          passwordHash: hashPassword(parsed.data.password),
          role: parsed.data.role,
          avatarInitials: getInitials(parsed.data.name),
          active: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          active: true,
          avatarInitials: true,
        },
      });

      if (parsed.data.role === "PROFESSOR") {
        await tx.teacher.create({
          data: {
            userId: user.id,
            registrationCode: `PROF-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
            specialty: parsed.data.specialty || "Docente",
            phone: parsed.data.phone || null,
            active: true,
          },
        });
      }

      return user;
    });

    await recordAuditLog({
      actor: admin,
      action: "USER_CREATED",
      entityType: "User",
      entityId: created.id,
      summary: `Cadastrou o usuário ${created.name} (${created.role}).`,
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
