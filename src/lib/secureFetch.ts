"use client";

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

let cachedIntegrityKey: string | null = null;

export function setClientIntegrityKey(key: string | null): void {
  cachedIntegrityKey = key;
}

async function getIntegrityKey(forceRefresh = false): Promise<string> {
  if (cachedIntegrityKey && !forceRefresh) return cachedIntegrityKey;
  const res = await fetch("/api/auth/me", { cache: "no-store" });
  if (!res.ok) {
    throw new Error("Sessão expirada. Entre novamente no sistema.");
  }
  const data = await res.json();
  if (!data?.integrityKey || typeof data.integrityKey !== "string") {
    throw new Error("Chave de integridade indisponível.");
  }
  cachedIntegrityKey = data.integrityKey;
  return data.integrityKey;
}

export interface EncryptedLoginRequestBody {
  challengeToken: string;
  clientPublicKeyJwk: JsonWebKey;
  iv: string;
  ciphertext: string;
}

/**
 * Busca desafio efêmero ECDH P-256 do servidor e cifra a senha com AES-256-GCM.
 * Nenhuma senha trafega em texto puro no HTTP/Burp Suite.
 */
export async function encryptLoginPayload(password: string): Promise<EncryptedLoginRequestBody> {
  const challengeRes = await fetch("/api/auth/challenge", { cache: "no-store" });
  const challengeJson = await challengeRes.json();
  if (!challengeRes.ok) {
    throw new Error(
      challengeJson.error ?? "Não foi possível iniciar o acesso seguro. Tente novamente."
    );
  }

  const { challengeToken, serverPublicKeyJwk, challengeId } = challengeJson as {
    challengeToken: string;
    serverPublicKeyJwk: JsonWebKey;
    challengeId?: string;
  };

  // Fallback de extração: servidor envia challengeId junto com o desafio público
  const serverKey = await window.crypto.subtle.importKey(
    "jwk",
    serverPublicKeyJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  const clientPair = await window.crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );

  const clientPublicKeyJwk = (await window.crypto.subtle.exportKey(
    "jwk",
    clientPair.publicKey
  )) as JsonWebKey;

  const sharedBits = await window.crypto.subtle.deriveBits(
    { name: "ECDH", public: serverKey },
    clientPair.privateKey,
    256
  );

  const aesKeyBytes = await window.crypto.subtle.digest("SHA-256", sharedBits);
  const aesKey = await window.crypto.subtle.importKey(
    "raw",
    aesKeyBytes,
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );

  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const payloadBytes = new TextEncoder().encode(
    JSON.stringify({
      password,
      challengeId,
      ts: Date.now(),
    })
  );

  const encryptedBuf = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aesKey,
    payloadBytes
  );

  return {
    challengeToken,
    clientPublicKeyJwk,
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(encryptedBuf)),
  };
}

/**
 * Envia requisições mutáveis (POST, PUT, PATCH, DELETE) assinadas com HMAC-SHA256
 * usando timestamp + nonce único para impedir adulteração ou replay no Burp Suite.
 */
export async function secureFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") {
    return fetch(input, init);
  }

  const rawBody = typeof init.body === "string" ? init.body : "";
  const url = new URL(input, window.location.origin);

  const buildHeaders = async (forceRefresh: boolean) => {
    const keyHex = await getIntegrityKey(forceRefresh);
    const key = await window.crypto.subtle.importKey(
      "raw",
      toArrayBuffer(hexToBytes(keyHex)),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const timestamp = String(Date.now());
    const nonce = window.crypto.randomUUID();
    const canonical = `${method}|${url.pathname}|${timestamp}|${nonce}|${rawBody}`;
    const sigBuf = await window.crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(canonical)
    );
    const signature = bytesToHex(new Uint8Array(sigBuf));

    const headers = new Headers(init.headers);
    if (rawBody && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    headers.set("X-Request-Timestamp", timestamp);
    headers.set("X-Request-Nonce", nonce);
    headers.set("X-Request-Signature", signature);
    return headers;
  };

  const headers = await buildHeaders(false);
  const res = await fetch(input, { ...init, headers, cache: "no-store" });
  return res;
}
