import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requirePermission,
  assertCanAccessStudent,
  canEditGradeFor,
  sanitizeStudentForUser,
  handleApiError,
} from "@/lib/auth";
import { getSchoolSettings } from "@/lib/settings";
import { getGradeStatusFromAverage } from "@/lib/grades";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";
import { STUDENT_STATUSES } from "@/lib/constants";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requirePermission(user, "students.read");
    const { id } = await context.params;
    await assertCanAccessStudent(user, id);

    const settings = await getSchoolSettings();

    const student = await prisma.student.findUnique({
      where: { id },
      include: {
        enrollments: {
          orderBy: { enrolledAt: "desc" },
          include: {
            schoolClass: {
              select: { id: true, name: true, gradeLevel: true, shift: true, schoolYear: true },
            },
          },
        },
        grades: {
          include: {
            subject: { select: { id: true, name: true, code: true } },
            schoolClass: { select: { id: true, name: true } },
            updatedBy: { select: { id: true, name: true } },
            histories: {
              orderBy: { changedAt: "desc" },
              include: { changedBy: { select: { id: true, name: true } } },
            },
          },
          orderBy: { subject: { name: "asc" } },
        },
        occurrences: {
          orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
          include: {
            author: { select: { id: true, name: true, role: true } },
            lastEditedBy: { select: { id: true, name: true } },
            schoolClass: { select: { id: true, name: true } },
            revisions: {
              orderBy: { editedAt: "desc" },
              include: { editedBy: { select: { id: true, name: true } } },
            },
          },
        },
        auditLogs: {
          orderBy: { createdAt: "desc" },
          take: 50,
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: "Aluno não encontrado." }, { status: 404 });
    }

    const sanitized = sanitizeStudentForUser(student, user, settings);
    const activeEnrollment = student.enrollments.find((e) => e.status === "ATIVA") ?? null;

    const grades = student.grades.map((g) => ({
      ...g,
      status: getGradeStatusFromAverage(g.annualAverage, settings),
      canEdit: canEditGradeFor(user, g.schoolClassId, g.subjectId),
    }));

    return NextResponse.json({
      student: {
        id: student.id,
        fullName: student.fullName,
        registrationNumber: student.registrationNumber,
        email: student.email,
        birthDate: student.birthDate,
        guardianName: student.guardianName,
        guardianPhone: sanitized.guardianPhone,
        guardianEmail: sanitized.guardianEmail,
        address: sanitized.address,
        contactsRestricted: sanitized.contactsRestricted,
        status: student.status,
        pedagogicalSummary: student.pedagogicalSummary,
        isDemo: student.isDemo,
        createdAt: student.createdAt,
        currentClass: activeEnrollment?.schoolClass ?? null,
        enrollments: student.enrollments,
      },
      grades,
      occurrences: student.occurrences.map((occ) => ({
        ...occ,
        canEdit:
          user.role === "ADMIN" ||
          user.role === "COORDENACAO" ||
          (user.permissions.includes("occurrences.edit") && occ.authorId === user.id),
      })),
      history: student.auditLogs,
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

const updateStudentSchema = z
  .object({
    fullName: z.string().trim().min(3, "Informe o nome completo.").optional(),
    email: z
      .string()
      .trim()
      .email("Informe um e-mail válido para o aluno.")
      .optional()
      .or(z.literal(""))
      .nullable(),
    birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data de nascimento inválida.").optional(),
    guardianName: z.string().trim().min(3, "Informe o nome do responsável.").optional(),
    guardianPhone: z.string().trim().optional().nullable(),
    guardianEmail: z
      .string()
      .trim()
      .email("Informe um e-mail válido.")
      .optional()
      .or(z.literal(""))
      .nullable(),
    address: z.string().trim().optional().nullable(),
    status: z.enum(STUDENT_STATUSES).optional(),
    pedagogicalSummary: z.string().trim().optional().nullable(),
  })
  .strict();

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requirePermission(user, "students.write", "Você não possui permissão para editar dados de alunos.");
    const { id } = await context.params;

    const existing = await prisma.student.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Aluno não encontrado." }, { status: 404 });
    }

    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = updateStudentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400 }
      );
    }

    const updated = await prisma.student.update({
      where: { id },
      data: {
        ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
        ...(parsed.data.email !== undefined ? { email: parsed.data.email || null } : {}),
        ...(parsed.data.birthDate !== undefined ? { birthDate: parsed.data.birthDate } : {}),
        ...(parsed.data.guardianName !== undefined ? { guardianName: parsed.data.guardianName } : {}),
        ...(parsed.data.guardianPhone !== undefined ? { guardianPhone: parsed.data.guardianPhone || null } : {}),
        ...(parsed.data.guardianEmail !== undefined ? { guardianEmail: parsed.data.guardianEmail || null } : {}),
        ...(parsed.data.address !== undefined ? { address: parsed.data.address || null } : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.pedagogicalSummary !== undefined
          ? { pedagogicalSummary: parsed.data.pedagogicalSummary || null }
          : {}),
      },
    });

    await recordAuditLog({
      actor: user,
      action: "STUDENT_UPDATED",
      entityType: "Student",
      entityId: updated.id,
      studentId: updated.id,
      summary: `Atualizou os dados cadastrais de ${updated.fullName}.`,
    });

    return NextResponse.json({ student: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
