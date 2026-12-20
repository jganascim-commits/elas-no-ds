"use client";

import React, { useEffect, useState } from "react";
import { X, Save } from "lucide-react";
import {
  OCCURRENCE_TYPES,
  OCCURRENCE_TYPE_LABELS,
  OCCURRENCE_STATUSES,
  OCCURRENCE_STATUS_LABELS,
} from "@/lib/constants";
import { toDateInputValue } from "@/lib/formatters";
import { useToast } from "@/components/ui/ToastProvider";
import { secureFetch } from "@/lib/secureFetch";

export interface StudentOption {
  id: string;
  fullName: string;
  registrationNumber: string;
  className?: string;
}

export interface EditableOccurrence {
  id: string;
  studentId: string;
  studentName: string;
  type: string;
  occurredAt: string;
  description: string;
  additionalNotes: string | null;
  status: string;
}

interface OccurrenceModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  fixedStudent?: StudentOption | null;
  students?: StudentOption[];
  editingOccurrence?: EditableOccurrence | null;
}

export function OccurrenceModal({
  open,
  onClose,
  onSaved,
  fixedStudent = null,
  students = [],
  editingOccurrence = null,
}: OccurrenceModalProps) {
  const { showToast } = useToast();
  const isEditing = Boolean(editingOccurrence);

  const [studentId, setStudentId] = useState("");
  const [type, setType] = useState("ANOTACAO_PEDAGOGICA");
  const [occurredAt, setOccurredAt] = useState(toDateInputValue(null));
  const [description, setDescription] = useState("");
  const [additionalNotes, setAdditionalNotes] = useState("");
  const [status, setStatus] = useState("REGISTRADA");
  const [editReason, setEditReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    if (editingOccurrence) {
      setStudentId(editingOccurrence.studentId);
      setType(editingOccurrence.type);
      setOccurredAt(toDateInputValue(editingOccurrence.occurredAt));
      setDescription(editingOccurrence.description);
      setAdditionalNotes(editingOccurrence.additionalNotes ?? "");
      setStatus(editingOccurrence.status);
      setEditReason("");
    } else {
      setStudentId(fixedStudent?.id ?? students[0]?.id ?? "");
      setType("ANOTACAO_PEDAGOGICA");
      setOccurredAt(toDateInputValue(null));
      setDescription("");
      setAdditionalNotes("");
      setStatus("REGISTRADA");
      setEditReason("");
    }
  }, [open, editingOccurrence, fixedStudent, students]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isEditing && !studentId) {
      setErrorMessage("Selecione um aluno para registrar a ocorrência.");
      return;
    }
    if (description.trim().length < 5) {
      setErrorMessage("Descreva a ocorrência com pelo menos 5 caracteres.");
      return;
    }
    if (isEditing && editReason.trim().length < 5) {
      setErrorMessage("Informe o motivo da correção para manter o histórico auditável.");
      return;
    }

    setSaving(true);
    try {
      const endpoint = isEditing
        ? `/api/occurrences/${editingOccurrence!.id}`
        : "/api/occurrences";
      const method = isEditing ? "PATCH" : "POST";
      const payload = isEditing
        ? {
            type,
            occurredAt,
            description: description.trim(),
            additionalNotes: additionalNotes.trim() || null,
            status,
            editReason: editReason.trim(),
          }
        : {
            studentId,
            type,
            occurredAt,
            description: description.trim(),
            additionalNotes: additionalNotes.trim() || null,
            status,
          };

      const res = await secureFetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error ?? "Não foi possível salvar o registro.");
        return;
      }

      showToast({
        tone: "success",
        title: isEditing ? "Registro corrigido com sucesso" : "Registro salvo com sucesso",
        description: isEditing
          ? "A versão anterior foi preservada no histórico de auditoria."
          : "O histórico do aluno foi atualizado automaticamente.",
      });
      onSaved();
      onClose();
    } catch {
      setErrorMessage("Falha de comunicação com o servidor. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface shadow-elevated animate-scale-in">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              {isEditing ? "Corrigir registro" : "Adicionar registro"}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {isEditing
                ? "A versão original continuará salva para fins de histórico escolar."
                : "Preencha as informações abaixo para registrar no histórico do aluno."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-subtle"
          >
            <X className="h-4 w-4" />
            Fechar
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {errorMessage ? (
            <div className="rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
              {errorMessage}
            </div>
          ) : null}

          <div>
            <label htmlFor="occ-student" className="field-label">
              1. Aluno
            </label>
            {isEditing ? (
              <input
                id="occ-student"
                type="text"
                disabled
                value={editingOccurrence?.studentName ?? ""}
                className="input-field"
              />
            ) : fixedStudent ? (
              <input
                id="occ-student"
                type="text"
                disabled
                value={`${fixedStudent.fullName} — Matrícula ${fixedStudent.registrationNumber}`}
                className="input-field"
              />
            ) : (
              <select
                id="occ-student"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                required
                className="input-field"
              >
                <option value="">Selecione um aluno...</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.registrationNumber})
                    {s.className ? ` — ${s.className}` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="occ-type" className="field-label">
                2. Tipo de registro
              </label>
              <select
                id="occ-type"
                value={type}
                onChange={(e) => {
                  const value = e.target.value;
                  setType(value);
                  if (!isEditing) {
                    if (value === "ACOMPANHAMENTO" || value === "SUSPENSAO" || value === "ADVERTENCIA_ESCRITA") {
                      setStatus("EM_ACOMPANHAMENTO");
                    } else {
                      setStatus("REGISTRADA");
                    }
                  }
                }}
                className="input-field"
              >
                {OCCURRENCE_TYPES.map((code) => (
                  <option key={code} value={code}>
                    {OCCURRENCE_TYPE_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="occ-date" className="field-label">
                3. Data
              </label>
              <input
                id="occ-date"
                type="date"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                required
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label htmlFor="occ-description" className="field-label">
              4. Descrição da ocorrência
            </label>
            <textarea
              id="occ-description"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Escreva de forma clara e objetiva o que aconteceu..."
              required
              className="input-field resize-y"
            />
          </div>

          <div>
            <label htmlFor="occ-notes" className="field-label">
              5. Observações adicionais (opcional)
            </label>
            <textarea
              id="occ-notes"
              rows={2}
              value={additionalNotes}
              onChange={(e) => setAdditionalNotes(e.target.value)}
              placeholder="Ex.: encaminhado à coordenação, responsável avisado..."
              className="input-field resize-y"
            />
          </div>

          <div>
            <label htmlFor="occ-status" className="field-label">
              Situação do registro
            </label>
            <select
              id="occ-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="input-field"
            >
              {OCCURRENCE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {OCCURRENCE_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          {isEditing ? (
            <div className="rounded-lg border border-attention-border bg-attention-soft p-4">
              <label htmlFor="occ-edit-reason" className="field-label text-attention">
                Motivo da correção (obrigatório para auditoria)
              </label>
              <input
                id="occ-edit-reason"
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Explique por que este registro está sendo corrigido..."
                required
                className="input-field bg-surface"
              />
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 border-t border-line pt-4">
            <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="h-4 w-4" />
              {saving ? "Salvando..." : isEditing ? "Salvar correção" : "Salvar registro"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
