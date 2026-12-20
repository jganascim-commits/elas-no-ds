import { prisma } from "./prisma";
import type { AuthUser } from "./auth";

export interface AuditInput {
  actor: Pick<AuthUser, "id" | "name" | "role"> | null;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  studentId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorId: input.actor?.id ?? null,
      actorName: input.actor?.name ?? "Sistema",
      actorRole: input.actor?.role ?? "ADMIN",
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary,
      studentId: input.studentId ?? null,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
    },
  });
}

export async function notifyRoles(params: {
  roles: Array<"ADMIN" | "COORDENACAO" | "PROFESSOR">;
  excludeUserId?: string;
  title: string;
  message: string;
  severity: "INFO" | "WARNING" | "CRITICAL" | "POSITIVE";
  linkUrl?: string;
}): Promise<void> {
  const users = await prisma.user.findMany({
    where: {
      active: true,
      role: { in: params.roles },
      ...(params.excludeUserId ? { id: { not: params.excludeUserId } } : {}),
    },
    select: { id: true },
  });

  if (users.length === 0) return;

  await prisma.notification.createMany({
    data: users.map((u) => ({
      userId: u.id,
      title: params.title,
      message: params.message,
      severity: params.severity,
      linkUrl: params.linkUrl ?? null,
    })),
  });
}
