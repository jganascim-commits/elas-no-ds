import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requirePermission, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { verifyMutatingRequest } from "@/lib/security";

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAuth();
    requirePermission(admin, "backup.manage", "Apenas administradores podem restaurar cópias de segurança.");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const payload = await verifyMutatingRequest<any>(request, admin.integrityKey);
    if (!payload || payload.application !== "COLÉGIO RCO" || !payload.data) {
      return NextResponse.json(
        { error: "Arquivo de backup inválido ou incompatível com o sistema COLÉGIO." },
        { status: 400 }
      );
    }

    if (payload.checksum) {
      const computed = crypto
        .createHash("sha256")
        .update(JSON.stringify(payload.data))
        .digest("hex");
      if (computed !== payload.checksum) {
        return NextResponse.json(
          { error: "A verificação de integridade do arquivo falhou. O backup pode estar corrompido." },
          { status: 400 }
        );
      }
    }

    const d = payload.data;

    await prisma.$transaction(async (tx) => {
      await tx.notification.deleteMany();
      await tx.auditLog.deleteMany();
      await tx.occurrenceRevision.deleteMany();
      await tx.occurrence.deleteMany();
      await tx.gradeHistory.deleteMany();
      await tx.grade.deleteMany();
      await tx.enrollment.deleteMany();
      await tx.teachingAssignment.deleteMany();
      await tx.student.deleteMany();
      await tx.schoolClass.deleteMany();
      await tx.subject.deleteMany();
      await tx.teacher.deleteMany();
      await tx.rolePermission.deleteMany();
      await tx.permission.deleteMany();
      await tx.schoolSettings.deleteMany();
      await tx.session.deleteMany();
      await tx.user.deleteMany();

      if (Array.isArray(d.users) && d.users.length) await tx.user.createMany({ data: d.users });
      if (Array.isArray(d.settings) && d.settings.length) await tx.schoolSettings.createMany({ data: d.settings });
      if (Array.isArray(d.permissions) && d.permissions.length) await tx.permission.createMany({ data: d.permissions });
      if (Array.isArray(d.rolePermissions) && d.rolePermissions.length) await tx.rolePermission.createMany({ data: d.rolePermissions });
      if (Array.isArray(d.teachers) && d.teachers.length) await tx.teacher.createMany({ data: d.teachers });
      if (Array.isArray(d.subjects) && d.subjects.length) await tx.subject.createMany({ data: d.subjects });
      if (Array.isArray(d.schoolClasses) && d.schoolClasses.length) await tx.schoolClass.createMany({ data: d.schoolClasses });
      if (Array.isArray(d.teachingAssignments) && d.teachingAssignments.length) await tx.teachingAssignment.createMany({ data: d.teachingAssignments });
      if (Array.isArray(d.students) && d.students.length) await tx.student.createMany({ data: d.students });
      if (Array.isArray(d.enrollments) && d.enrollments.length) await tx.enrollment.createMany({ data: d.enrollments });
      if (Array.isArray(d.grades) && d.grades.length) await tx.grade.createMany({ data: d.grades });
      if (Array.isArray(d.gradeHistories) && d.gradeHistories.length) await tx.gradeHistory.createMany({ data: d.gradeHistories });
      if (Array.isArray(d.occurrences) && d.occurrences.length) await tx.occurrence.createMany({ data: d.occurrences });
      if (Array.isArray(d.occurrenceRevisions) && d.occurrenceRevisions.length) await tx.occurrenceRevision.createMany({ data: d.occurrenceRevisions });
      if (Array.isArray(d.auditLogs) && d.auditLogs.length) await tx.auditLog.createMany({ data: d.auditLogs });
    });

    await recordAuditLog({
      actor: admin,
      action: "BACKUP_RESTORED",
      entityType: "Backup",
      entityId: String(payload.exportedAt ?? "restore"),
      summary: `Restaurou cópia de segurança exportada em ${payload.exportedAt ?? "data não informada"}.`,
    });

    return NextResponse.json({
      ok: true,
      message: "Backup restaurado com sucesso. Por segurança, entre novamente no sistema.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
