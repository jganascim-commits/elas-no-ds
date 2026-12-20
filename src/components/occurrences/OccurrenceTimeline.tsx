"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Calendar, User, Pencil, History, ChevronDown, ChevronUp } from "lucide-react";
import {
  OCCURRENCE_TYPE_LABELS,
  OCCURRENCE_TYPE_TONES,
  OCCURRENCE_STATUS_LABELS,
  OCCURRENCE_STATUS_TONES,
} from "@/lib/constants";
import { formatDatePtBr, formatDateTimePtBr } from "@/lib/formatters";
import { StatusBadge } from "@/components/ui/StatusBadge";

export interface OccurrenceRevisionItem {
  id: string;
  previousType: string;
  previousOccurredAt: string;
  previousDescription: string;
  previousAdditionalNotes: string | null;
  previousStatus: string;
  editReason: string;
  editedAt: string;
  editedBy: { id: string; name: string } | null;
}

export interface OccurrenceItem {
  id: string;
  studentId: string;
  schoolClassId: string;
  type: string;
  occurredAt: string;
  description: string;
  additionalNotes: string | null;
  status: string;
  editCount: number;
  lastEditedAt: string | null;
  canEdit?: boolean;
  student?: { id: string; fullName: string; registrationNumber: string };
  schoolClass?: { id: string; name: string };
  author: { id: string; name: string; role: string };
  lastEditedBy?: { id: string; name: string } | null;
  revisions?: OccurrenceRevisionItem[];
}

export function OccurrenceTimeline({
  occurrences,
  showStudentLink = false,
  onEdit,
  emptyMessage = "Nenhum registro encontrado para os filtros selecionados.",
}: {
  occurrences: OccurrenceItem[];
  showStudentLink?: boolean;
  onEdit?: (occurrence: OccurrenceItem) => void;
  emptyMessage?: string;
}) {
  const [expandedRevisions, setExpandedRevisions] = useState<Record<string, boolean>>({});

  const toggleRevision = (id: string) => {
    setExpandedRevisions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (occurrences.length === 0) {
    return (
      <div className="card-surface p-10 text-center">
        <p className="text-sm font-medium text-ink-secondary">{emptyMessage}</p>
        <p className="mt-1 text-xs text-ink-muted">
          Use o botão &quot;+ Adicionar registro&quot; para lançar uma nova anotação ou ocorrência.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {occurrences.map((occ) => {
        const typeTone = OCCURRENCE_TYPE_TONES[occ.type] ?? "neutral";
        const statusTone = OCCURRENCE_STATUS_TONES[occ.status] ?? "neutral";
        const borderAccent =
          typeTone === "danger"
            ? "border-l-danger"
            : typeTone === "attention"
              ? "border-l-attention"
              : typeTone === "positive"
                ? "border-l-positive"
                : typeTone === "brand"
                  ? "border-l-brand"
                  : "border-l-slate-300";
        const revisions = occ.revisions ?? [];
        const isExpanded = Boolean(expandedRevisions[occ.id]);

        return (
          <article
            key={occ.id}
            className={`card-surface border-l-4 p-5 ${borderAccent}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    label={OCCURRENCE_TYPE_LABELS[occ.type] ?? occ.type}
                    tone={typeTone}
                  />
                  <StatusBadge
                    label={OCCURRENCE_STATUS_LABELS[occ.status] ?? occ.status}
                    tone={statusTone}
                  />
                  {occ.editCount > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                      <History className="h-3 w-3" />
                      Corrigido {occ.editCount}×
                    </span>
                  ) : null}
                </div>

                {showStudentLink && occ.student ? (
                  <p className="text-sm font-semibold text-ink">
                    <Link
                      href={`/alunos/${occ.student.id}`}
                      className="text-brand hover:underline"
                    >
                      {occ.student.fullName}
                    </Link>
                    {occ.schoolClass ? (
                      <span className="ml-2 font-normal text-ink-muted">
                        • {occ.schoolClass.name}
                      </span>
                    ) : null}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5 font-medium text-ink-secondary">
                  <Calendar className="h-3.5 w-3.5" />
                  {formatDatePtBr(occ.occurredAt)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5" />
                  {occ.author.name}
                </span>
                {occ.canEdit && onEdit ? (
                  <button
                    type="button"
                    onClick={() => onEdit(occ)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Corrigir registro
                  </button>
                ) : null}
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-ink">{occ.description}</p>

            {occ.additionalNotes ? (
              <div className="mt-3 rounded-lg border border-line bg-canvas px-3.5 py-2.5">
                <p className="text-xs font-semibold text-ink-secondary">Observações adicionais</p>
                <p className="mt-0.5 text-sm text-ink-secondary">{occ.additionalNotes}</p>
              </div>
            ) : null}

            {(occ.lastEditedAt && occ.lastEditedBy) || revisions.length > 0 ? (
              <div className="mt-3 border-t border-line pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-ink-muted">
                    {occ.lastEditedBy && occ.lastEditedAt
                      ? `Última correção por ${occ.lastEditedBy.name} em ${formatDateTimePtBr(occ.lastEditedAt)}.`
                      : "Este registro possui histórico de correções."}
                  </p>
                  {revisions.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => toggleRevision(occ.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                    >
                      <History className="h-3.5 w-3.5" />
                      {isExpanded
                        ? "Ocultar versões anteriores"
                        : `Ver histórico de alterações (${revisions.length})`}
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ) : null}
                </div>

                {isExpanded && revisions.length > 0 ? (
                  <div className="mt-3 space-y-2.5 rounded-lg border border-line bg-subtle p-3">
                    {revisions.map((rev) => (
                      <div key={rev.id} className="rounded-lg border border-line bg-surface p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-ink-muted">
                          <span className="font-semibold text-ink-secondary">
                            Editado por {rev.editedBy?.name ?? "Usuário"} em {formatDateTimePtBr(rev.editedAt)}
                          </span>
                          <span>
                            Tipo anterior: {OCCURRENCE_TYPE_LABELS[rev.previousType] ?? rev.previousType}
                          </span>
                        </div>
                        <p className="mt-1.5 font-medium text-attention">
                          Motivo: {rev.editReason}
                        </p>
                        <p className="mt-1 text-ink-secondary">
                          <span className="font-semibold">Texto anterior:</span> {rev.previousDescription}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
