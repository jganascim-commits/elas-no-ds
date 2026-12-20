import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import {
  attachSessionCookie,
  createSignedSession,
  handleApiError,
} from "@/lib/auth";
import {
  attachRateLimitCookie,
  checkLoginRateLimit,
  clearRateLimitCookie,
  decryptLoginChallengePayload,
  recordLoginFailure,
  resetLoginRateLimit,
} from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

const encryptedLoginSchema = z
  .object({
    challengeToken: z.string().min(20),
    clientPublicKeyJwk: z
      .object({
        kty: z.literal("EC"),
        crv: z.literal("P-256"),
        x: z.string().min(10),
        y: z.string().min(10),
      })
      .passthrough(),
    iv: z.string().min(10),
    ciphertext: z.string().min(16),
  })
  .strict();

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: NextRequest) {
  try {
    // 1. Verificar bloqueio por IP (máximo 5 tentativas em 15 minutos)
    const rateStatus = await checkLoginRateLimit(request);
    if (rateStatus.blocked) {
      const response = NextResponse.json(
        {
          error:
            "Muitas tentativas incorretas. Este IP foi bloqueado temporariamente por segurança.",
          retryAfterSeconds: rateStatus.retryAfterSeconds,
          remainingAttempts: 0,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateStatus.retryAfterSeconds) },
        }
      );
      attachRateLimitCookie(response, rateStatus.state);
      return response;
    }

    // 2. Exigir payload criptografado ECDH + AES-256-GCM (rejeita senha em texto puro)
    const rawBody = await request.text();
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      const nextRate = await recordLoginFailure(request);
      const res = NextResponse.json(
        { error: "Requisição de acesso inválida e bloqueada.", remainingAttempts: nextRate.remainingAttempts },
        { status: nextRate.blocked ? 429 : 403 }
      );
      attachRateLimitCookie(res, nextRate.state);
      return res;
    }

    const parsed = encryptedLoginSchema.safeParse(parsedJson);
    if (!parsed.success) {
      const nextRate = await recordLoginFailure(request);
      const res = NextResponse.json(
        {
          error:
            "Envio de credencial não criptografado ou adulterado. Requisição bloqueada pelo servidor.",
          remainingAttempts: nextRate.remainingAttempts,
        },
        { status: nextRate.blocked ? 429 : 403 }
      );
      attachRateLimitCookie(res, nextRate.state);
      return res;
    }

    // 3. Decifrar pacote efêmero (qualquer edição de 1 bit no Burp falha aqui)
    let password: string;
    try {
      const decrypted = decryptLoginChallengePayload(request, {
        challengeToken: parsed.data.challengeToken,
        clientPublicKeyJwk: parsed.data.clientPublicKeyJwk as JsonWebKey,
        iv: parsed.data.iv,
        ciphertext: parsed.data.ciphertext,
      });
      password = decrypted.password;
    } catch (err) {
      await delay(220);
      const nextRate = await recordLoginFailure(request);
      const res = NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Integridade do pacote de login violada. Requisição bloqueada.",
          remainingAttempts: nextRate.remainingAttempts,
        },
        { status: nextRate.blocked ? 429 : 403 }
      );
      attachRateLimitCookie(res, nextRate.state);
      return res;
    }

    // 4. Validar senha contra o administrador principal (JP)
    const adminUser = await prisma.user.findFirst({
      where: { role: "ADMIN", active: true },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        active: true,
        avatarInitials: true,
      },
    });

    if (!adminUser || !verifyPassword(password, adminUser.passwordHash)) {
      await delay(220);
      const nextRate = await recordLoginFailure(request);
      const message = nextRate.blocked
        ? "Limite de 5 tentativas excedido. Este IP foi bloqueado por 15 minutos por segurança."
        : `Senha incorreta. Tentativas restantes antes do bloqueio: ${nextRate.remainingAttempts}.`;
      const res = NextResponse.json(
        {
          error: message,
          remainingAttempts: nextRate.remainingAttempts,
          retryAfterSeconds: nextRate.retryAfterSeconds,
        },
        {
          status: nextRate.blocked ? 429 : 401,
          ...(nextRate.blocked
            ? { headers: { "Retry-After": String(nextRate.retryAfterSeconds) } }
            : {}),
        }
      );
      attachRateLimitCookie(res, nextRate.state);
      return res;
    }

    // 5. Login autorizado -> limpar bloqueio do IP e emitir sessão assinada stateless
    await resetLoginRateLimit(request);
    const { rawToken, expiresAt } = createSignedSession(
      adminUser.id,
      adminUser.role as "ADMIN" | "PROFESSOR" | "COORDENACAO"
    );

    await recordAuditLog({
      actor: {
        id: adminUser.id,
        name: adminUser.name,
        role: adminUser.role as "ADMIN" | "PROFESSOR" | "COORDENACAO",
      },
      action: "USER_LOGIN",
      entityType: "Session",
      entityId: adminUser.id,
      summary: `${adminUser.name} acessou o sistema.`,
    });

    const response = NextResponse.json(
      {
        user: {
          id: adminUser.id,
          name: adminUser.name,
          email: adminUser.email,
          role: adminUser.role,
          avatarInitials: adminUser.avatarInitials,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    attachSessionCookie(response, rawToken, expiresAt);
    clearRateLimitCookie(response);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
