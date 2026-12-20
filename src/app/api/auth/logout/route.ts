import { NextResponse } from "next/server";
import { getCurrentUser, revokeCurrentSession, handleApiError } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export async function POST() {
  try {
    const user = await getCurrentUser();
    await revokeCurrentSession();

    if (user) {
      await recordAuditLog({
        actor: user,
        action: "USER_LOGOUT",
        entityType: "Session",
        entityId: user.id,
        summary: `${user.name} encerrou a sessão.`,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
