import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requirePermission,
  getAuthorizedClassIds,
  sanitizeStudentForUser,
  handleApiError,
} from "@/lib/auth";
import { getSchoolSettings } from "@/lib/settings";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";
import { STUDENT_STATUSES } from "@/lib/constants";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    requirePermission(user, "students.read", "Você não possui permissão para consultar alunos.");
    const settings = await getSchoolSettings();
    const allowedClassIds = getAuthorizedClassIds(user);

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim() ?? "";
    const classId = searchParams.get("classId")?.trim() ?? "";
    const status = searchParams.get("status")?.trim() ?? "";

    if (classId && allowedClassIds && !allowedClassIds.includes(classId)) {
      return NextResponse.json({ error: "Você não possui acesso à turma selecionada." }, { status: 403 });
    }

    const where: Record<string, unknown> = {};

    if (search) {
      where.OR = [
        { fullName: { contains: search } },
        { registrationNumber: { contains: search } },
        { email: { contains: search } },
      ];
    }

    if (status && status !== "ALL") {
      where.status = status;
    }

    if (classId && classId !== "ALL") {
      where.enrollments = {
        some: {
          status: "ATIVA",
          schoolClassId: classId,
        },
      };
    } else if (allowedClassIds) {
      where.enrollments = {
        some: {
          status: "ATIVA",
          schoolClassId: { in: allowedClassIds },
        },
      };
    }

    const students = await prisma.student.findMany({
      where,
      orderBy: { fullName: "asc" },
      include: {
        enrollments: {
          where: { status: "ATIVA" },
          orderBy: { enrolledAt: "desc" },
          take: 1,
          include: {
            schoolClass: {
              select: { id: true, name: true, gradeLevel: true, shift: true, schoolYear: true },
            },
          },
        },
        _count: {
          select: {
            occurrences: true,
          },
        },
      },
    });

    const formatted = students.map((s) => {
      const sanitized = sanitizeStudentForUser(s, user, settings);
      const currentEnrollment = s.enrollments[0] ?? null;
      return {
        id: s.id,
        fullName: s.fullName,
        registrationNumber: s.registrationNumber,
        email: s.email,
        birthDate: s.birthDate,
        guardianName: s.guardianName,
        guardianPhone: sanitized.guardianPhone,
        guardianEmail: sanitized.guardianEmail,
        address: sanitized.address,
        contactsRestricted: sanitized.contactsRestricted,
        status: s.status,
        pedagogicalSummary: s.pedagogicalSummary,
        isDemo: s.isDemo,
        currentClass: currentEnrollment ? currentEnrollment.schoolClass : null,
        occurrenceCount: s._count.occurrences,
      };
    });

    return NextResponse.json({ students: formatted });
  } catch (error) {
    return handleApiError(error);
  }
}

const createStudentSchema = z
  .object({
    fullName: z.string().trim().min(3, "Informe o nome completo do aluno."),
    registrationNumber: z.string().trim().min(3, "Informe o número de matrícula."),
    email: z
      .string()
      .trim()
      .email("Informe um e-mail válido para o aluno.")
      .optional()
      .or(z.literal(""))
      .nullable(),
    birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data de nascimento válida."),
    guardianName: z.string().trim().min(3, "Informe o nome do responsável."),
    guardianPhone: z.string().trim().optional().nullable(),
    guardianEmail: z
      .string()
      .trim()
      .email("Informe um e-mail válido para o responsável.")
      .optional()
      .or(z.literal(""))
      .nullable(),
    address: z.string().trim().optional().nullable(),
    status: z.enum(STUDENT_STATUSES).optional().default("ATIVO"),
    schoolClassId: z.string().trim().optional().nullable(),
    pedagogicalSummary: z.string().trim().optional().nullable(),
  })
  .strict();

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    requirePermission(user, "students.write", "Apenas administradores podem cadastrar novos alunos.");
    const settings = await getSchoolSettings();

    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = createStudentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." },
        { status: 400 }
      );
    }

    const existing = await prisma.student.findUnique({
      where: { registrationNumber: parsed.data.registrationNumber },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Já existe um aluno cadastrado com este número de matrícula." },
        { status: 409 }
      );
    }

    const student = await prisma.$transaction(async (tx) => {
      const created = await tx.student.create({
        data: {
          fullName: parsed.data.fullName,
          registrationNumber: parsed.data.registrationNumber,
          email: parsed.data.email || null,
          birthDate: parsed.data.birthDate,
          guardianName: parsed.data.guardianName,
          guardianPhone: parsed.data.guardianPhone || null,
          guardianEmail: parsed.data.guardianEmail || null,
          address: parsed.data.address || null,
          status: parsed.data.status,
          pedagogicalSummary: parsed.data.pedagogicalSummary || null,
          isDemo: false,
        },
      });

      if (parsed.data.schoolClassId) {
        const cls = await tx.schoolClass.findUnique({
          where: { id: parsed.data.schoolClassId },
          include: {
            assignments: {
              select: { subjectId: true },
            },
          },
        });
        if (cls) {
          await tx.enrollment.create({
            data: {
              studentId: created.id,
              schoolClassId: cls.id,
              schoolYear: cls.schoolYear,
              status: "ATIVA",
              createdById: user.id,
            },
          });

          const uniqueSubjectIds = Array.from(new Set(cls.assignments.map((a) => a.subjectId)));
          for (const subjectId of uniqueSubjectIds) {
            await tx.grade.create({
              data: {
                studentId: created.id,
                schoolClassId: cls.id,
                subjectId,
                schoolYear: cls.schoolYear,
                finalSum: 0,
                annualAverage: 0,
                updatedById: user.id,
              },
            });
          }
        }
      }

      return created;
    });

    await recordAuditLog({
      actor: user,
      action: "STUDENT_CREATED",
      entityType: "Student",
      entityId: student.id,
      studentId: student.id,
      summary: `Cadastrou o aluno ${student.fullName} (Matrícula ${student.registrationNumber}).`,
    });

    return NextResponse.json(
      { student: sanitizeStudentForUser(student, user, settings) },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
