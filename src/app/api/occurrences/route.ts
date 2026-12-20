import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requirePermission,
  getAuthorizedClassIds,
  assertCanAccessStudent,
  handleApiError,
} from "@/lib/auth";
import { recordAuditLog, notifyRoles } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";
import {
  OCCURRENCE_TYPES,
  OCCURRENCE_STATUSES,
  OCCURRENCE_TYPE_LABELS,
} from "@/lib/constants";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    requirePermission(user, "occurrences.read");
    const allowedClassIds = getAuthorizedClassIds(user);

    const { searchParams } = new URL(request.url);
    const studentId = searchParams.get("studentId")?.trim() ?? "";
    const classId = searchParams.get("classId")?.trim() ?? "";
    const type = searchParams.get("type")?.trim() ?? "";
    const status = searchParams.get("status")?.trim() ?? "";
    const search = searchParams.get("search")?.trim() ?? "";
    const startDate = searchParams.get("startDate")?.trim() ?? "";
    const endDate = searchParams.get("endDate")?.trim() ?? "";

    if (classId && classId !== "ALL" && allowedClassIds && !allowedClassIds.includes(classId)) {
      return NextResponse.json({ error: "Você não possui acesso a esta turma." }, { status: 403 });
    }

    const where: Record<string, unknown> = {};

    if (studentId) {
      await assertCanAccessStudent(user, studentId);
      where.studentId = studentId;
    }

    if (classId && classId !== "ALL") {
      where.schoolClassId = classId;
    } else if (allowedClassIds) {
      where.schoolClassId = { in: allowedClassIds };
    }

    if (type && type !== "ALL") where.type = type;
    if (status && status !== "ALL") where.status = status;

    if (startDate || endDate) {
      const occurredAtFilter: { gte?: Date; lte?: Date } = {};
      if (startDate) occurredAtFilter.gte = new Date(`${startDate}T00:00:00`);
      if (endDate) occurredAtFilter.lte = new Date(`${endDate}T23:59:59`);
      where.occurredAt = occurredAtFilter;
    }

    if (search) {
      where.OR = [
        { description: { contains: search } },
        { additionalNotes: { contains: search } },
        { student: { fullName: { contains: search } } },
        { student: { registrationNumber: { contains: search } } },
      ];
    }

    const occurrences = await prisma.occurrence.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      include: {
        student: {
          select: { id: true, fullName: true, registrationNumber: true },
        },
        schoolClass: {
          select: { id: true, name: true },
        },
        author: {
          select: { id: true, name: true, role: true },
        },
        lastEditedBy: {
          select: { id: true, name: true },
        },
        revisions: {
          orderBy: { editedAt: "desc" },
          include: {
            editedBy: { select: { id: true, name: true } },
          },
        },
      },
    });

    const formatted = occurrences.map((occ) => ({
      ...occ,
      canEdit:
        user.role === "ADMIN" ||
        user.role === "COORDENACAO" ||
        (user.permissions.includes("occurrences.edit") && occ.authorId === user.id),
    }));

    return NextResponse.json({ occurrences: formatted });
  } catch (error) {
    return handleApiError(error);
  }
}

const createOccurrenceSchema = z.object({
  studentId: z.string().min(1, "Selecione o aluno."),
  type: z.enum(OCCURRENCE_TYPES, { message: "Selecione o tipo de registro." }),
  occurredAt: z.string().min(1, "Informe a data do registro."),
  description: z.string().trim().min(5, "Descreva a ocorrência com pelo menos 5 caracteres."),
  additionalNotes: z.string().trim().optional().nullable(),
  status: z.enum(OCCURRENCE_STATUSES).optional().default("REGISTRADA"),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    requirePermission(user, "occurrences.create", "Você não possui permissão para registrar ocorrências.");

    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = createOccurrenceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados do registro inválidos." },
        { status: 400 }
      );
    }

    await assertCanAccessStudent(user, parsed.data.studentId);

    const student = await prisma.student.findUnique({
      where: { id: parsed.data.studentId },
      include: {
        enrollments: {
          where: { status: "ATIVA" },
          orderBy: { enrolledAt: "desc" },
          take: 1,
          include: { schoolClass: { select: { id: true, name: true } } },
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: "Aluno não encontrado." }, { status: 404 });
    }

    const activeClass = student.enrollments[0]?.schoolClass;
    if (!activeClass) {
      return NextResponse.json(
        { error: "Este aluno ainda não está vinculado a uma turma ativa." },
        { status: 400 }
      );
    }

    const occurredDate = /^\d{4}-\d{2}-\d{2}$/.test(parsed.data.occurredAt)
      ? new Date(`${parsed.data.occurredAt}T12:00:00`)
      : new Date(parsed.data.occurredAt);

    if (Number.isNaN(occurredDate.getTime())) {
      return NextResponse.json({ error: "A data informada é inválida." }, { status: 400 });
    }

    const created = await prisma.occurrence.create({
      data: {
        studentId: student.id,
        schoolClassId: activeClass.id,
        type: parsed.data.type,
        occurredAt: occurredDate,
        description: parsed.data.description,
        additionalNotes: parsed.data.additionalNotes || null,
        status: parsed.data.status,
        authorId: user.id,
      },
      include: {
        student: { select: { id: true, fullName: true, registrationNumber: true } },
        schoolClass: { select: { id: true, name: true } },
        author: { select: { id: true, name: true, role: true } },
        lastEditedBy: { select: { id: true, name: true } },
        revisions: true,
      },
    });

    if (
      parsed.data.type === "SUSPENSAO" ||
      parsed.data.type === "ADVERTENCIA_ESCRITA" ||
      parsed.data.type === "ACOMPANHAMENTO"
    ) {
      await notifyRoles({
        roles: ["ADMIN", "COORDENACAO"],
        excludeUserId: user.id,
        title: `${OCCURRENCE_TYPE_LABELS[parsed.data.type]} registrada`,
        message: `${student.fullName} (${activeClass.name}) recebeu um registro de ${OCCURRENCE_TYPE_LABELS[parsed.data.type].toLowerCase()} por ${user.name}.`,
        severity: parsed.data.type === "SUSPENSAO" || parsed.data.type === "ADVERTENCIA_ESCRITA" ? "CRITICAL" : "WARNING",
        linkUrl: `/alunos/${student.id}`,
      });
    }

    await recordAuditLog({
      actor: user,
      action: "OCCURRENCE_CREATED",
      entityType: "Occurrence",
      entityId: created.id,
      studentId: student.id,
      summary: `Registrou ${OCCURRENCE_TYPE_LABELS[parsed.data.type].toLowerCase()} para ${student.fullName} (${activeClass.name}).`,
    });

    return NextResponse.json({ occurrence: { ...created, canEdit: true } }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
