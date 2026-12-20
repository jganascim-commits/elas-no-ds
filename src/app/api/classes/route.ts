import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, getAuthorizedClassIds, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";
import { SHIFTS } from "@/lib/constants";

export async function GET() {
  try {
    const user = await requireAuth();
    requirePermission(user, "classes.read");
    const allowedClassIds = getAuthorizedClassIds(user);

    const classes = await prisma.schoolClass.findMany({
      where: allowedClassIds
        ? { id: { in: allowedClassIds }, active: true }
        : { active: true },
      orderBy: [{ schoolYear: "desc" }, { name: "asc" }],
      include: {
        _count: {
          select: {
            enrollments: { where: { status: "ATIVA" } },
            occurrences: true,
          },
        },
        assignments: {
          include: {
            teacher: {
              include: {
                user: { select: { id: true, name: true, avatarInitials: true } },
              },
            },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
      },
    });

    const formatted = classes.map((cls) => {
      const uniqueSubjects = Array.from(
        new Map(cls.assignments.map((a) => [a.subject.id, a.subject])).values()
      );
      const uniqueTeachers = Array.from(
        new Map(
          cls.assignments.map((a) => [
            a.teacher.id,
            {
              id: a.teacher.id,
              name: a.teacher.user.name,
              specialty: a.teacher.specialty,
              initials: a.teacher.user.avatarInitials,
            },
          ])
        ).values()
      );

      return {
        id: cls.id,
        name: cls.name,
        gradeLevel: cls.gradeLevel,
        schoolYear: cls.schoolYear,
        shift: cls.shift,
        studentCount: cls._count.enrollments,
        occurrenceCount: cls._count.occurrences,
        subjects: uniqueSubjects,
        teachers: uniqueTeachers,
      };
    });

    return NextResponse.json({ classes: formatted });
  } catch (error) {
    return handleApiError(error);
  }
}

const createClassSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da turma."),
  gradeLevel: z.string().trim().min(2, "Informe a série."),
  schoolYear: z.coerce.number().int().min(2020).max(2040),
  shift: z.enum(SHIFTS),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    requirePermission(user, "classes.manage", "Apenas administradores podem criar turmas.");

    const body = await verifyMutatingRequest(request, user.integrityKey);
    const parsed = createClassSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados da turma inválidos." },
        { status: 400 }
      );
    }

    const exists = await prisma.schoolClass.findFirst({
      where: { name: parsed.data.name, schoolYear: parsed.data.schoolYear },
    });
    if (exists) {
      return NextResponse.json(
        { error: "Já existe uma turma com este nome neste ano letivo." },
        { status: 409 }
      );
    }

    const created = await prisma.schoolClass.create({
      data: parsed.data,
    });

    await recordAuditLog({
      actor: user,
      action: "CLASS_CREATED",
      entityType: "SchoolClass",
      entityId: created.id,
      summary: `Criou a turma ${created.name} (${created.schoolYear}).`,
    });

    return NextResponse.json({ schoolClass: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
