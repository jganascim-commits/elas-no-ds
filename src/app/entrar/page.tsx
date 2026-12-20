"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, ArrowRight, ShieldCheck, AlertTriangle } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { encryptLoginPayload, setClientIntegrityKey } from "@/lib/secureFetch";

export default function EntrarPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);
    try {
      const encryptedBody = await encryptLoginPayload(password);

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(encryptedBody),
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429) {
          setBlocked(true);
        }
        setErrorMessage(data.error ?? "Não foi possível entrar no sistema.");
        setPassword("");
        return;
      }

      setClientIntegrityKey(null);
      setBlocked(false);
      router.push("/");
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Falha de conexão segura com o servidor. Tente novamente."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="absolute right-5 top-5 animate-fade-up">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md space-y-6 animate-fade-up">
        {/* Identidade */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-sky-400 text-2xl font-bold text-white shadow-elevated">
            C
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink">
            COLÉGIO — 1º TDS
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Registro de Classe Online
          </p>
        </div>

        {/* Cartão de senha única */}
        <div className="card-surface p-7 sm:p-8 animate-scale-in">
          <h2 className="font-display text-xl font-bold text-ink">
            Acesso Administrativo
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
            Para acessar a parte administrativa, informe a senha.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {errorMessage ? (
              <div
                role="alert"
                className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
                  blocked
                    ? "border-danger-border bg-danger-soft text-danger"
                    : "border-attention-border bg-attention-soft text-attention"
                }`}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            <div>
              <label htmlFor="admin-password" className="field-label">
                Senha administrativa
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  disabled={blocked || loading}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite a senha"
                  className="input-field pl-10"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={blocked || loading}
              className="btn-primary w-full rounded-xl py-3"
            >
              {loading ? "Validando acesso..." : blocked ? "Acesso bloqueado" : "Entrar"}
              {!loading && !blocked ? <ArrowRight className="h-4 w-4" /> : null}
            </button>
          </form>

          <div className="mt-6 flex items-center justify-center gap-2 border-t border-line pt-4 text-xs text-ink-muted">
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand" />
            <span>Conexão protegida e bloqueio após 5 tentativas incorretas por IP.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
