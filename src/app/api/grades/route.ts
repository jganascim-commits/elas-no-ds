import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requirePermission,
  getAuthorizedClassIds,
  canEditGradeFor,
  assertCanEditGrade,
  handleApiError,
} from "@/lib/auth";
import { getSchoolSettings } from "@/lib/settings";
import {
  calculateTrimesterGrades,
  formatGradePtBr,
  getGradeStatusFromAverage,
} from "@/lib/grades";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    requirePermission(user, "grades.read");
    const settings = await getSchoolSettings();
    const allowedClassIds = getAuthorizedClassIds(user);

    const { searchParams } = new URL(request.url);
    const schoolClassId = searchParams.get("schoolClassId")?.trim() ?? "";
    const subjectId = searchParams.get("subjectId")?.trim() ?? "";
    const studentId = searchParams.get("studentId")?.trim() ?? "";
    const search = searchParams.get("search")?.trim() ?? "";

    if (schoolClassId && schoolClassId !== "ALL" && allowedClassIds && !allowedClassIds.includes(schoolClassId)) {
      return NextResponse.json({ error: "Você não possui acesso a esta turma." }, { status: 403 });
    }

    const where: Record<string, unknown> = {
      schoolYear: settings.currentSchoolYear,
    };

    if (schoolClassId && schoolClassId !== "ALL") {
      where.schoolClassId = schoolClassId;
    } else if (allowedClassIds) {
      where.schoolClassId = { in: allowedClassIds };
    }

    if (subjectId && subjectId !== "ALL") where.subjectId = subjectId;
    if (studentId && studentId !== "ALL") where.studentId = studentId;

    if (search) {
      where.student = {
        OR: [
          { fullName: { contains: search } },
          { registrationNumber: { contains: search } },
        ],
      };
    }

    const grades = await prisma.grade.findMany({
      where,
      include: {
        student: {
          select: { id: true, fullName: true, registrationNumber: true, status: true },
        },
        schoolClass: { select: { id: true, name: true, shift: true } },
        subject: { select: { id: true, name: true, code: true } },
        updatedBy: { select: { id: true, name: true } },
        _count: { select: { histories: true } },
      },
      orderBy: [
        { schoolClass: { name: "asc" } },
        { subject: { name: "asc" } },
        { student: { fullName: "asc" } },
      ],
    });

    const formatted = grades.map((g) => {
      const calc = calculateTrimesterGrades(g.trimester1, g.trimester2, g.trimester3, settings);
      return {
        id: g.id,
        studentId: g.studentId,
        schoolClassId: g.schoolClassId,
        subjectId: g.subjectId,
        schoolYear: g.schoolYear,
        trimester1: g.trimester1,
        trimester2: g.trimester2,
        trimester3: g.trimester3,
        finalSum: calc.finalSum,
        annualAverage: calc.annualAverage,
        status: getGradeStatusFromAverage(calc.annualAverage, settings),
        student: g.student,
        schoolClass: g.schoolClass,
        subject: g.subject,
        updatedBy: g.updatedBy,
        updatedAt: g.updatedAt,
        historyCount: g._count.histories,
        canEdit: canEditGradeFor(user, g.schoolClassId, g.subjectId),
      };
    });

    return NextResponse.json({
      grades: formatted,
      settings: {
        schoolName: settings.schoolName,
        currentSchoolYear: settings.currentSchoolYear,
        minPassingAverage: settings.minPassingAverage,
        attentionMinAverage: settings.attentionMinAverage,
        maxTrimesterGrade: settings.maxTrimesterGrade,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const gradeItemSchema = z.object({
  studentId: z.string().min(1),
  schoolClassId: z.string().min(1),
  subjectId: z.string().min(1),
  trimester1: z.number().nullable(),
  trimester2: z.number().nullable(),
  trimester3: z.number().nullable(),
  reason: z.string().trim().optional().nullable(),
});

const putGradesSchema = z.object({
  items: z.array(gradeItemSchema).min(1, "Nenhuma nota informada para salvar."),
});

export async function PUT(request: NextRequest) {
  try {
    const user = await requireAuth();
    requirePermission(user, "grades.write", "Você não possui permissão para alterar notas.");
    const settings = await getSchoolSettings();

    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = putGradesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Valores de notas inválidos." },
        { status: 400 }
      );
    }

    // Validar permissões e limites antes de gravar qualquer registro
    for (const item of parsed.data.items) {
      assertCanEditGrade(user, item.schoolClassId, item.subjectId);
      for (const value of [item.trimester1, item.trimester2, item.trimester3]) {
        if (value !== null) {
          if (value < 0 || value > settings.maxTrimesterGrade) {
            return NextResponse.json(
              {
                error: `Cada nota trimestral deve estar entre 0 e ${formatGradePtBr(settings.maxTrimesterGrade)}.`,
              },
              { status: 400 }
            );
          }
        }
      }
    }

    const updatedResults = [];

    for (const item of parsed.data.items) {
      const calc = calculateTrimesterGrades(
        item.trimester1,
        item.trimester2,
        item.trimester3,
        settings
      );

      const existing = await prisma.grade.findUnique({
        where: {
          studentId_schoolClassId_subjectId_schoolYear: {
            studentId: item.studentId,
            schoolClassId: item.schoolClassId,
            subjectId: item.subjectId,
            schoolYear: settings.currentSchoolYear,
          },
        },
        include: {
          student: { select: { fullName: true } },
          subject: { select: { name: true } },
        },
      });

      if (
        existing &&
        existing.trimester1 === item.trimester1 &&
        existing.trimester2 === item.trimester2 &&
        existing.trimester3 === item.trimester3
      ) {
        updatedResults.push({ ...existing, status: calc.status, canEdit: true });
        continue;
      }

      const saved = await prisma.$transaction(async (tx) => {
        const upserted = await tx.grade.upsert({
          where: {
            studentId_schoolClassId_subjectId_schoolYear: {
              studentId: item.studentId,
              schoolClassId: item.schoolClassId,
              subjectId: item.subjectId,
              schoolYear: settings.currentSchoolYear,
            },
          },
          create: {
            studentId: item.studentId,
            schoolClassId: item.schoolClassId,
            subjectId: item.subjectId,
            schoolYear: settings.currentSchoolYear,
            trimester1: item.trimester1,
            trimester2: item.trimester2,
            trimester3: item.trimester3,
            finalSum: calc.finalSum,
            annualAverage: calc.annualAverage,
            updatedById: user.id,
          },
          update: {
            trimester1: item.trimester1,
            trimester2: item.trimester2,
            trimester3: item.trimester3,
            finalSum: calc.finalSum,
            annualAverage: calc.annualAverage,
            updatedById: user.id,
          },
          include: {
            student: { select: { fullName: true } },
            subject: { select: { name: true } },
            updatedBy: { select: { id: true, name: true } },
          },
        });

        await tx.gradeHistory.create({
          data: {
            gradeId: upserted.id,
            studentId: item.studentId,
            subjectId: item.subjectId,
            previousT1: existing?.trimester1 ?? null,
            previousT2: existing?.trimester2 ?? null,
            previousT3: existing?.trimester3 ?? null,
            newT1: item.trimester1,
            newT2: item.trimester2,
            newT3: item.trimester3,
            previousAnnualAverage: existing?.annualAverage ?? 0,
            newAnnualAverage: calc.annualAverage,
            reason: item.reason || "Lançamento ou atualização de nota trimestral.",
            changedById: user.id,
          },
        });

        return upserted;
      });

      await recordAuditLog({
        actor: user,
        action: "GRADE_UPDATED",
        entityType: "Grade",
        entityId: saved.id,
        studentId: saved.studentId,
        summary: `Atualizou notas de ${saved.subject.name} de ${saved.student.fullName} (Média anual: ${formatGradePtBr(saved.annualAverage)}).`,
      });

      updatedResults.push({ ...saved, status: calc.status, canEdit: true });
    }

    return NextResponse.json({
      grades: updatedResults,
      message: "Notas salvas e médias recalculadas com sucesso.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
