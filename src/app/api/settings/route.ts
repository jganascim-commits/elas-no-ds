import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { getSchoolSettings } from "@/lib/settings";
import { calculateTrimesterGrades } from "@/lib/grades";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

export async function GET() {
  try {
    await requireAuth();
    const settings = await getSchoolSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}

const updateSettingsSchema = z.object({
  schoolName: z.string().trim().min(2, "Informe o nome da instituição.").max(80).optional(),
  currentSchoolYear: z.coerce.number().int().min(2020).max(2040).optional(),
  minPassingAverage: z.coerce.number().min(1, "A nota mínima deve ser maior que zero.").max(100),
  attentionMinAverage: z.coerce.number().min(0).max(100),
  maxTrimesterGrade: z.coerce.number().min(10).max(1000),
  allowTeacherContactView: z.boolean().optional(),
});

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth();
    requirePermission(user, "settings.manage", "Apenas administradores podem alterar as configurações da escola.");

    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Configurações inválidas." },
        { status: 400 }
      );
    }

    if (parsed.data.attentionMinAverage >= parsed.data.minPassingAverage) {
      return NextResponse.json(
        { error: "A faixa de atenção deve ser menor que a nota mínima para aprovação." },
        { status: 400 }
      );
    }

    if (parsed.data.minPassingAverage > parsed.data.maxTrimesterGrade) {
      return NextResponse.json(
        { error: "A nota mínima para aprovação não pode ultrapassar a nota máxima do trimestre." },
        { status: 400 }
      );
    }

    const updated = await prisma.schoolSettings.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        schoolName: parsed.data.schoolName ?? "COLÉGIO",
        currentSchoolYear: parsed.data.currentSchoolYear ?? 2026,
        minPassingAverage: parsed.data.minPassingAverage,
        attentionMinAverage: parsed.data.attentionMinAverage,
        maxTrimesterGrade: parsed.data.maxTrimesterGrade,
        allowTeacherContactView: parsed.data.allowTeacherContactView ?? false,
        updatedById: user.id,
      },
      update: {
        ...(parsed.data.schoolName !== undefined ? { schoolName: parsed.data.schoolName } : {}),
        ...(parsed.data.currentSchoolYear !== undefined
          ? { currentSchoolYear: parsed.data.currentSchoolYear }
          : {}),
        minPassingAverage: parsed.data.minPassingAverage,
        attentionMinAverage: parsed.data.attentionMinAverage,
        maxTrimesterGrade: parsed.data.maxTrimesterGrade,
        ...(parsed.data.allowTeacherContactView !== undefined
          ? { allowTeacherContactView: parsed.data.allowTeacherContactView }
          : {}),
        updatedById: user.id,
      },
    });

    // Garantir coerência dos valores salvos em Grade (soma e média aritmética)
    const allGrades = await prisma.grade.findMany();
    for (const g of allGrades) {
      const calc = calculateTrimesterGrades(g.trimester1, g.trimester2, g.trimester3, updated);
      if (g.finalSum !== calc.finalSum || g.annualAverage !== calc.annualAverage) {
        await prisma.grade.update({
          where: { id: g.id },
          data: { finalSum: calc.finalSum, annualAverage: calc.annualAverage },
        });
      }
    }

    await recordAuditLog({
      actor: user,
      action: "SETTINGS_UPDATED",
      entityType: "SchoolSettings",
      entityId: "default",
      summary: `Atualizou critérios de aprovação: mínimo ${updated.minPassingAverage.toFixed(2).replace(".", ",")} pontos (atenção a partir de ${updated.attentionMinAverage.toFixed(2).replace(".", ",")}).`,
    });

    return NextResponse.json({ settings: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
