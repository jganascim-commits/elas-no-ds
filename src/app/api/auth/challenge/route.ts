import { NextRequest, NextResponse } from "next/server";
import { checkLoginRateLimit, createLoginChallenge } from "@/lib/security";

export async function GET(request: NextRequest) {
  const rate = await checkLoginRateLimit(request);
  if (rate.blocked) {
    return NextResponse.json(
      {
        error:
          "Muitas tentativas incorretas. Este IP foi bloqueado temporariamente por segurança.",
        retryAfterSeconds: rate.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const challenge = createLoginChallenge(request);
  return NextResponse.json(challenge, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
