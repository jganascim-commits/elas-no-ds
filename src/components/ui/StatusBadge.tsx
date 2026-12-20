import React from "react";

export type BadgeTone = "positive" | "attention" | "danger" | "brand" | "neutral";

const TONE_CLASSES: Record<BadgeTone, string> = {
  positive: "bg-positive-soft text-positive border-positive-border",
  attention: "bg-attention-soft text-attention border-attention-border",
  danger: "bg-danger-soft text-danger border-danger-border",
  brand: "bg-brand-soft text-brand border-brand-border",
  neutral: "bg-subtle text-ink-secondary border-line",
};

export function StatusBadge({
  label,
  tone = "neutral",
  className = "",
}: {
  label: string;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-tight ${TONE_CLASSES[tone]} ${className}`}
    >
      {label}
    </span>
  );
}
