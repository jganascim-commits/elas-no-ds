"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/ui/ThemeProvider";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, mounted, setTheme } = useTheme();
  const isDark = mounted && theme === "dark";

  return (
    <div
      role="group"
      aria-label="Alternar tema da interface"
      className={`inline-flex items-center gap-1 rounded-full border border-line bg-subtle p-1 ${className}`}
    >
      <button
        type="button"
        onClick={() => setTheme("light")}
        aria-pressed={!isDark}
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-all ${
          !isDark
            ? "bg-surface text-ink shadow-sm"
            : "text-ink-muted hover:text-ink"
        }`}
      >
        <Sun className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">Claro</span>
      </button>
      <button
        type="button"
        onClick={() => setTheme("dark")}
        aria-pressed={isDark}
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-all ${
          isDark
            ? "bg-surface text-ink shadow-sm"
            : "text-ink-muted hover:text-ink"
        }`}
      >
        <Moon className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">Escuro</span>
      </button>
    </div>
  );
}
