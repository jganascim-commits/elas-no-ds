import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export async function GET() {
  try {
    const admin = await requireAuth();
    requirePermission(
      admin,
      "backup.manage",
      "Apenas administradores podem exportar cópias de segurança."
    );

    const [
      settings,
      permissions,
      rolePermissions,
      users,
      teachers,
      subjects,
      schoolClasses,
      teachingAssignments,
      students,
      enrollments,
      grades,
      gradeHistories,
      occurrences,
      occurrenceRevisions,
      auditLogs,
    ] = await Promise.all([
      prisma.schoolSettings.findMany(),
      prisma.permission.findMany(),
      prisma.rolePermission.findMany(),
      // Nunca exportar passwordHash no arquivo de backup
      prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          active: true,
          avatarInitials: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.teacher.findMany(),
      prisma.subject.findMany(),
      prisma.schoolClass.findMany(),
      prisma.teachingAssignment.findMany(),
      prisma.student.findMany(),
      prisma.enrollment.findMany(),
      prisma.grade.findMany(),
      prisma.gradeHistory.findMany(),
      prisma.occurrence.findMany(),
      prisma.occurrenceRevision.findMany(),
      prisma.auditLog.findMany(),
    ]);

    const data = {
      settings,
      permissions,
      rolePermissions,
      users,
      teachers,
      subjects,
      schoolClasses,
      teachingAssignments,
      students,
      enrollments,
      grades,
      gradeHistories,
      occurrences,
      occurrenceRevisions,
      auditLogs,
    };

    const serializedData = JSON.stringify(data);
    const checksum = crypto.createHash("sha256").update(serializedData).digest("hex");

    const backupPayload = {
      application: "COLÉGIO RCO",
      version: "1.0.0",
      exportedAt: new Date().toISOString(),
      exportedBy: admin.email,
      checksum,
      data,
    };

    await recordAuditLog({
      actor: admin,
      action: "BACKUP_EXPORTED",
      entityType: "Backup",
      entityId: checksum.slice(0, 12),
      summary: `Exportou cópia de segurança (${students.length} alunos, ${occurrences.length} ocorrências, ${grades.length} notas).`,
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(backupPayload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="colegio-backup-${dateStamp}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
