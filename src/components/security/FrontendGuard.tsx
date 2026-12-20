"use client";

import React, { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";

/**
 * Proteção de frontend contra inspeção casual (botão direito, F12, atalhos de DevTools
 * e detecção de abertura do painel de desenvolvedor). A segurança real permanece no servidor.
 */
export function FrontendGuard() {
  const [devToolsDetected, setDevToolsDetected] = useState(false);

  useEffect(() => {
    const blockContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    const blockShortcuts = (event: KeyboardEvent) => {
      const key = event.key.toUpperCase();
      const ctrlOrMeta = event.ctrlKey || event.metaKey;

      if (key === "F12") {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (ctrlOrMeta && event.shiftKey && ["I", "J", "C", "K"].includes(key)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (ctrlOrMeta && ["U", "S"].includes(key)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const checkDevTools = () => {
      const widthDiff = window.outerWidth - window.innerWidth;
      const heightDiff = window.outerHeight - window.innerHeight;
      const isOpen = widthDiff > 175 || heightDiff > 175;
      setDevToolsDetected(isOpen);
    };

    document.addEventListener("contextmenu", blockContextMenu);
    window.addEventListener("keydown", blockShortcuts, true);
    window.addEventListener("resize", checkDevTools);
    const interval = window.setInterval(checkDevTools, 1200);
    checkDevTools();

    return () => {
      document.removeEventListener("contextmenu", blockContextMenu);
      window.removeEventListener("keydown", blockShortcuts, true);
      window.removeEventListener("resize", checkDevTools);
      window.clearInterval(interval);
    };
  }, []);

  if (!devToolsDetected) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-canvas/95 p-6 text-center backdrop-blur-md"
      role="alertdialog"
      aria-modal="true"
    >
      <div className="max-w-md rounded-2xl border border-danger-border bg-surface p-8 shadow-elevated">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-danger-soft text-danger">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-ink">
          Acesso de inspeção bloqueado
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          As ferramentas de inspeção do navegador não são permitidas neste sistema por segurança.
          Feche o painel de desenvolvedor para continuar utilizando a plataforma.
        </p>
      </div>
    </div>
  );
}
