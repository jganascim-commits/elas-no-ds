import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

export async function GET() {
  try {
    await requireAuth();
    const subjects = await prisma.subject.findMany({
      orderBy: { name: "asc" },
      include: {
        _count: {
          select: { assignments: true, grades: true },
        },
      },
    });
    return NextResponse.json({ subjects });
  } catch (error) {
    return handleApiError(error);
  }
}

const createSubjectSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da disciplina."),
  code: z.string().trim().min(2, "Informe a sigla (ex.: PORT, MAT).").max(10),
});

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAuth();
    requirePermission(admin, "settings.manage", "Apenas administradores podem cadastrar disciplinas.");
    const body = await verifyMutatingRequest(request, admin.integrityKey);
    const parsed = createSubjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados da disciplina inválidos." },
        { status: 400 }
      );
    }

    const code = parsed.data.code.toUpperCase();
    const exists = await prisma.subject.findFirst({
      where: {
        OR: [{ name: parsed.data.name }, { code }],
      },
    });
    if (exists) {
      return NextResponse.json(
        { error: "Já existe uma disciplina com este nome ou sigla." },
        { status: 409 }
      );
    }

    const created = await prisma.subject.create({
      data: {
        name: parsed.data.name,
        code,
        active: true,
      },
    });

    await recordAuditLog({
      actor: admin,
      action: "SUBJECT_CREATED",
      entityType: "Subject",
      entityId: created.id,
      summary: `Cadastrou a disciplina ${created.name} (${created.code}).`,
    });

    return NextResponse.json({ subject: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
