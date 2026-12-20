import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requirePermission,
  assertCanAccessClass,
  handleApiError,
} from "@/lib/auth";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requirePermission(user, "grades.read");
    const { id } = await context.params;

    const grade = await prisma.grade.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, fullName: true, registrationNumber: true } },
        subject: { select: { id: true, name: true } },
        schoolClass: { select: { id: true, name: true } },
      },
    });

    if (!grade) {
      return NextResponse.json({ error: "Registro de nota não encontrado." }, { status: 404 });
    }

    assertCanAccessClass(user, grade.schoolClassId);

    const history = await prisma.gradeHistory.findMany({
      where: { gradeId: id },
      orderBy: { changedAt: "desc" },
      include: {
        changedBy: { select: { id: true, name: true, role: true } },
      },
    });

    return NextResponse.json({ grade, history });
  } catch (error) {
    return handleApiError(error);
  }
}
