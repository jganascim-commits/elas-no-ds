import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "./prisma";

const SESSION_SECRET =
  process.env.SESSION_SECRET ?? "colegio-rco-institutional-2026-dev-secret";

function deriveMasterKey(purpose: string): Buffer {
  return crypto.createHmac("sha256", SESSION_SECRET).update(purpose).digest();
}

const CHALLENGE_ENC_KEY = deriveMasterKey("login-challenge-aes-256-gcm");
const RATE_COOKIE_KEY = deriveMasterKey("rate-limit-cookie-hmac");
const SESSION_SIGN_KEY = deriveMasterKey("stateless-session-hmac");

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 min
export const LOGIN_BLOCK_MS = 15 * 60 * 1000; // 15 min
export const RATE_LIMIT_COOKIE_NAME = "colegio_rl";

const CHALLENGE_TTL_MS = 60 * 1000; // 60s
const REQUEST_MAX_SKEW_MS = 45 * 1000; // ±45s
const NONCE_TTL_MS = 60 * 1000;

// Caches em memória (por instância serverless) + persistência em DB/cookie para rate limit
const globalSec = globalThis as unknown as {
  __colegioUsedChallenges?: Map<string, number>;
  __colegioUsedNonces?: Map<string, number>;
  __colegioRateMemory?: Map<string, { attempts: number; windowStart: number; blockedUntil: number | null }>;
};

const usedChallenges =
  globalSec.__colegioUsedChallenges ?? (globalSec.__colegioUsedChallenges = new Map());
const usedNonces =
  globalSec.__colegioUsedNonces ?? (globalSec.__colegioUsedNonces = new Map());
const rateMemory =
  globalSec.__colegioRateMemory ?? (globalSec.__colegioRateMemory = new Map());

function pruneMap(map: Map<string, number>, now: number) {
  if (map.size < 2000) return;
  for (const [k, exp] of map.entries()) {
    if (exp <= now) map.delete(k);
  }
}

export function getClientIp(request: NextRequest): string {
  // Prioriza cabeçalho confiável do Vercel para impedir spoofing via X-Forwarded-For
  const vercelFwd = request.headers.get("x-vercel-forwarded-for");
  if (vercelFwd) {
    return vercelFwd.split(",")[0].trim() || "unknown";
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return "local-127.0.0.1";
}

export function hashIp(ip: string): string {
  return crypto.createHmac("sha256", SESSION_SECRET).update(`ip:${ip}`).digest("hex");
}

function readRateLimitCookie(request: NextRequest): {
  attempts: number;
  windowStart: number;
  blockedUntil: number | null;
} | null {
  const raw = request.cookies.get(RATE_LIMIT_COOKIE_NAME)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac("sha256", RATE_COOKIE_KEY)
    .update(payloadB64)
    .digest("base64url");
  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (
      typeof parsed.attempts !== "number" ||
      typeof parsed.windowStart !== "number"
    ) {
      return null;
    }
    return {
      attempts: parsed.attempts,
      windowStart: parsed.windowStart,
      blockedUntil: typeof parsed.blockedUntil === "number" ? parsed.blockedUntil : null,
    };
  } catch {
    return null;
  }
}

export function attachRateLimitCookie(
  response: NextResponse,
  state: { attempts: number; windowStart: number; blockedUntil: number | null }
): void {
  const payloadB64 = Buffer.from(JSON.stringify(state), "utf8").toString("base64url");
  const sigB64 = crypto
    .createHmac("sha256", RATE_COOKIE_KEY)
    .update(payloadB64)
    .digest("base64url");
  response.cookies.set(RATE_LIMIT_COOKIE_NAME, `${payloadB64}.${sigB64}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.VERCEL === "1" || (process.env.NODE_ENV === "production" && process.env.ALLOW_INSECURE_COOKIES === "false"),
    path: "/",
    maxAge: 60 * 60,
  });
}

export function clearRateLimitCookie(response: NextResponse): void {
  response.cookies.set(RATE_LIMIT_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}

export interface RateLimitStatus {
  blocked: boolean;
  attempts: number;
  remainingAttempts: number;
  retryAfterSeconds: number;
  state: { attempts: number; windowStart: number; blockedUntil: number | null };
}

async function getCombinedRateState(request: NextRequest, ipHash: string) {
  const now = Date.now();
  const mem = rateMemory.get(ipHash);
  const cookieState = readRateLimitCookie(request);

  let dbState: { attempts: number; windowStart: number; blockedUntil: number | null } | null = null;
  try {
    const row = await prisma.loginRateLimit.findUnique({ where: { ipHash } });
    if (row) {
      dbState = {
        attempts: row.attempts,
        windowStart: row.windowStart.getTime(),
        blockedUntil: row.blockedUntil ? row.blockedUntil.getTime() : null,
      };
    }
  } catch {
    // continua com memória + cookie caso DB esteja momentaneamente indisponível
  }

  let attempts = 0;
  let windowStart = now;
  let blockedUntil: number | null = null;

  for (const candidate of [mem, cookieState, dbState]) {
    if (!candidate) continue;
    const isWindowActive = now - candidate.windowStart < LOGIN_WINDOW_MS;
    const isBlocked = Boolean(candidate.blockedUntil && candidate.blockedUntil > now);
    if (isBlocked) {
      blockedUntil = Math.max(blockedUntil ?? 0, candidate.blockedUntil!);
    }
    if (isWindowActive || isBlocked) {
      if (candidate.attempts > attempts) {
        attempts = candidate.attempts;
        windowStart = candidate.windowStart;
      }
    }
  }

  return { attempts, windowStart, blockedUntil };
}

export async function checkLoginRateLimit(request: NextRequest): Promise<RateLimitStatus> {
  const ipHash = hashIp(getClientIp(request));
  const now = Date.now();
  const state = await getCombinedRateState(request, ipHash);

  if (state.blockedUntil && state.blockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((state.blockedUntil - now) / 1000));
    return {
      blocked: true,
      attempts: state.attempts,
      remainingAttempts: 0,
      retryAfterSeconds,
      state,
    };
  }

  if (state.attempts >= MAX_LOGIN_ATTEMPTS && now - state.windowStart < LOGIN_WINDOW_MS) {
    const blockedUntil = state.windowStart + LOGIN_BLOCK_MS;
    const blockedState = { attempts: state.attempts, windowStart: state.windowStart, blockedUntil };
    rateMemory.set(ipHash, blockedState);
    return {
      blocked: true,
      attempts: state.attempts,
      remainingAttempts: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((blockedUntil - now) / 1000)),
      state: blockedState,
    };
  }

  return {
    blocked: false,
    attempts: state.attempts,
    remainingAttempts: Math.max(0, MAX_LOGIN_ATTEMPTS - state.attempts),
    retryAfterSeconds: 0,
    state,
  };
}

export async function recordLoginFailure(request: NextRequest): Promise<RateLimitStatus> {
  const ipHash = hashIp(getClientIp(request));
  const now = Date.now();
  const current = await getCombinedRateState(request, ipHash);

  const windowActive = now - current.windowStart < LOGIN_WINDOW_MS;
  const attempts = windowActive ? current.attempts + 1 : 1;
  const windowStart = windowActive ? current.windowStart : now;
  const blockedUntil = attempts >= MAX_LOGIN_ATTEMPTS ? now + LOGIN_BLOCK_MS : null;

  const nextState = { attempts, windowStart, blockedUntil };
  rateMemory.set(ipHash, nextState);

  try {
    await prisma.loginRateLimit.upsert({
      where: { ipHash },
      create: {
        ipHash,
        attempts,
        windowStart: new Date(windowStart),
        blockedUntil: blockedUntil ? new Date(blockedUntil) : null,
      },
      update: {
        attempts,
        windowStart: new Date(windowStart),
        blockedUntil: blockedUntil ? new Date(blockedUntil) : null,
      },
    });
  } catch {
    // tolerante a falha de escrita em /tmp
  }

  return {
    blocked: Boolean(blockedUntil),
    attempts,
    remainingAttempts: Math.max(0, MAX_LOGIN_ATTEMPTS - attempts),
    retryAfterSeconds: blockedUntil ? Math.ceil((blockedUntil - now) / 1000) : 0,
    state: nextState,
  };
}

export async function resetLoginRateLimit(request: NextRequest): Promise<void> {
  const ipHash = hashIp(getClientIp(request));
  rateMemory.delete(ipHash);
  try {
    await prisma.loginRateLimit.deleteMany({ where: { ipHash } });
  } catch {
    // noop
  }
}

// =========================================================================
// HANDSHAKE CRIPTOGRAFADO PARA LOGIN (ECDH P-256 + AES-256-GCM)
// Nenhuma senha trafega em texto puro no HTTP/Burp Suite.
// =========================================================================

export interface LoginChallengeResult {
  challengeId: string;
  challengeToken: string;
  serverPublicKeyJwk: JsonWebKey;
  expiresAt: number;
}

export function createLoginChallenge(request: NextRequest): LoginChallengeResult {
  const ipHash = hashIp(getClientIp(request));
  const challengeId = crypto.randomUUID();
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;

  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });

  const serverPublicKeyJwk = publicKey.export({ format: "jwk" }) as JsonWebKey;
  const privateKeyDerB64 = privateKey
    .export({ type: "pkcs8", format: "der" })
    .toString("base64");

  const secretPayload = JSON.stringify({
    challengeId,
    ipHash,
    expiresAt,
    privateKeyDerB64,
  });

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", CHALLENGE_ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(secretPayload, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const challengeToken = [
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");

  return { challengeId, challengeToken, serverPublicKeyJwk, expiresAt };
}

export interface EncryptedLoginPayload {
  challengeToken: string;
  clientPublicKeyJwk: JsonWebKey;
  iv: string;
  ciphertext: string;
}

export function decryptLoginChallengePayload(
  request: NextRequest,
  payload: EncryptedLoginPayload
): { password: string; challengeId: string } {
  const now = Date.now();
  pruneMap(usedChallenges, now);

  const parts = payload.challengeToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Token de desafio inválido.");
  }

  const [ivB64, tagB64, encB64] = parts;
  const decipherToken = crypto.createDecipheriv(
    "aes-256-gcm",
    CHALLENGE_ENC_KEY,
    Buffer.from(ivB64, "base64url")
  );
  decipherToken.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decryptedTokenRaw = Buffer.concat([
    decipherToken.update(Buffer.from(encB64, "base64url")),
    decipherToken.final(),
  ]).toString("utf8");

  const tokenData = JSON.parse(decryptedTokenRaw) as {
    challengeId: string;
    ipHash: string;
    expiresAt: number;
    privateKeyDerB64: string;
  };

  if (tokenData.expiresAt < now) {
    throw new Error("Desafio de segurança expirado. Tente novamente.");
  }

  const currentIpHash = hashIp(getClientIp(request));
  if (tokenData.ipHash !== currentIpHash) {
    throw new Error("Origem da requisição divergente.");
  }

  if (usedChallenges.has(tokenData.challengeId)) {
    throw new Error("Repetição de desafio bloqueada (anti-replay).");
  }
  usedChallenges.set(tokenData.challengeId, tokenData.expiresAt + 10_000);

  const serverPrivateKey = crypto.createPrivateKey({
    key: Buffer.from(tokenData.privateKeyDerB64, "base64"),
    format: "der",
    type: "pkcs8",
  });

  const clientPublicKey = crypto.createPublicKey({
    key: payload.clientPublicKeyJwk as crypto.JsonWebKey,
    format: "jwk",
  });

  const sharedSecret = crypto.diffieHellman({
    privateKey: serverPrivateKey,
    publicKey: clientPublicKey,
  });

  // Derivar chave AES-256 via SHA-256 do segredo ECDH (compatível com Web Crypto)
  const aesKey = crypto.createHash("sha256").update(sharedSecret).digest();

  const cipherCombined = Buffer.from(payload.ciphertext, "base64url");
  if (cipherCombined.length < 17) {
    throw new Error("Dados cifrados inválidos.");
  }

  // Web Crypto AES-GCM anexa a authTag de 16 bytes ao final do ciphertext
  const ciphertext = cipherCombined.subarray(0, cipherCombined.length - 16);
  const authTag = cipherCombined.subarray(cipherCombined.length - 16);

  const payloadDecipher = crypto.createDecipheriv(
    "aes-256-gcm",
    aesKey,
    Buffer.from(payload.iv, "base64url")
  );
  payloadDecipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([
    payloadDecipher.update(ciphertext),
    payloadDecipher.final(),
  ]).toString("utf8");

  const inner = JSON.parse(plaintext) as {
    password?: string;
    challengeId?: string;
    ts?: number;
  };

  if (
    typeof inner.password !== "string" ||
    inner.password.length === 0 ||
    inner.challengeId !== tokenData.challengeId ||
    typeof inner.ts !== "number" ||
    Math.abs(now - inner.ts) > CHALLENGE_TTL_MS
  ) {
    throw new Error("Integridade do pacote de login violada.");
  }

  return { password: inner.password, challengeId: tokenData.challengeId };
}

// =========================================================================
// SESSÃO STATELESS ASSINADA (funciona 100% no Vercel Serverless)
// =========================================================================

export interface SignedSessionClaims {
  uid: string;
  role: "ADMIN" | "PROFESSOR" | "COORDENACAO";
  jti: string;
  iat: number;
  exp: number;
}

export function signSessionToken(
  userId: string,
  role: "ADMIN" | "PROFESSOR" | "COORDENACAO",
  durationMs: number
): { token: string; expiresAt: Date; jti: string } {
  const now = Date.now();
  const expiresAt = new Date(now + durationMs);
  const jti = crypto.randomUUID();
  const claims: SignedSessionClaims = {
    uid: userId,
    role,
    jti,
    iat: now,
    exp: expiresAt.getTime(),
  };

  const payloadB64 = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  const sigB64 = crypto
    .createHmac("sha256", SESSION_SIGN_KEY)
    .update(payloadB64)
    .digest("base64url");

  return {
    token: `${payloadB64}.${sigB64}`,
    expiresAt,
    jti,
  };
}

export function verifySignedSessionToken(token: string): SignedSessionClaims | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SIGN_KEY)
    .update(payloadB64)
    .digest("base64url");

  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const claims = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as SignedSessionClaims;
    if (!claims.uid || !claims.jti || typeof claims.exp !== "number") return null;
    if (claims.exp < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

export function deriveSessionIntegrityKey(jti: string): string {
  return crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(`${jti}:integrity`)
    .digest("hex");
}

// =========================================================================
// VERIFICAÇÃO DE INTEGRIDADE ANTI-BURP EM TODAS AS REQUISIÇÕES MUTÁVEIS
// =========================================================================

const FORBIDDEN_FIELDS = new Set([
  "passwordHash",
  "__proto__",
  "constructor",
  "prototype",
]);

function hasForbiddenKey(obj: unknown): boolean {
  if (!obj || typeof obj !== "object") return false;
  if (Array.isArray(obj)) return obj.some(hasForbiddenKey);
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (FORBIDDEN_FIELDS.has(key)) return true;
    if (hasForbiddenKey((obj as Record<string, unknown>)[key])) return true;
  }
  return false;
}

export class IntegrityError extends Error {
  status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

export async function verifyMutatingRequest<T = unknown>(
  request: NextRequest,
  integrityKey: string
): Promise<T> {
  const now = Date.now();
  pruneMap(usedNonces, now);

  // 1. Verificar Origin / Host (anti-CSRF)
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        throw new IntegrityError("Origem da requisição não autorizada.");
      }
    } catch {
      throw new IntegrityError("Cabeçalho de origem inválido.");
    }
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    throw new IntegrityError("Requisição entre sites bloqueada por segurança.");
  }

  // 2. Ler corpo bruto uma única vez
  const rawBody = await request.text();

  // 3. Exigir cabeçalhos de integridade
  const timestampStr = request.headers.get("x-request-timestamp");
  const nonce = request.headers.get("x-request-nonce");
  const signature = request.headers.get("x-request-signature");

  if (!timestampStr || !nonce || !signature) {
    throw new IntegrityError(
      "Assinatura de integridade ausente. Requisição bloqueada pelo servidor."
    );
  }

  const timestamp = Number(timestampStr);
  if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > REQUEST_MAX_SKEW_MS) {
    throw new IntegrityError(
      "Requisição expirada ou com relógio divergente. Recarregue a página e tente novamente."
    );
  }

  if (nonce.length < 16 || usedNonces.has(nonce)) {
    throw new IntegrityError(
      "Repetição de requisição detectada e bloqueada (anti-replay)."
    );
  }

  // 4. Conferir HMAC-SHA256
  const pathname = new URL(request.url).pathname;
  const canonical = `${request.method.toUpperCase()}|${pathname}|${timestampStr}|${nonce}|${rawBody}`;
  const expectedHex = crypto
    .createHmac("sha256", Buffer.from(integrityKey, "hex"))
    .update(canonical, "utf8")
    .digest("hex");

  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expectedHex, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new IntegrityError(
      "Alteração de requisição detectada e bloqueada pelo servidor."
    );
  }

  usedNonces.set(nonce, now + NONCE_TTL_MS);

  if (!rawBody) {
    return {} as T;
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new IntegrityError("Formato de conteúdo não permitido.", 415);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new IntegrityError("Corpo JSON inválido.", 400);
  }

  if (hasForbiddenKey(parsed)) {
    throw new IntegrityError("Campo protegido detectado e bloqueado pelo servidor.");
  }

  return parsed as T;
}
