"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Save, History, Search, X, Lock } from "lucide-react";
import {
  calculateTrimesterGrades,
  formatGradePtBr,
  formatPointsPtBr,
  parseGradeInput,
} from "@/lib/grades";
import { formatDateTimePtBr } from "@/lib/formatters";
import { GRADE_STATUS_LABELS, GRADE_STATUS_TONES } from "@/lib/constants";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { secureFetch } from "@/lib/secureFetch";

interface GradeRow {
  id: string;
  studentId: string;
  schoolClassId: string;
  subjectId: string;
  trimester1: number | null;
  trimester2: number | null;
  trimester3: number | null;
  finalSum: number;
  annualAverage: number;
  status: string;
  student: { id: string; fullName: string; registrationNumber: string };
  schoolClass: { id: string; name: string };
  subject: { id: string; name: string; code: string };
  updatedBy: { id: string; name: string } | null;
  updatedAt: string;
  historyCount: number;
  canEdit: boolean;
}

interface GradeSettings {
  schoolName: string;
  currentSchoolYear: number;
  minPassingAverage: number;
  attentionMinAverage: number;
  maxTrimesterGrade: number;
}

interface DraftValues {
  t1: string;
  t2: string;
  t3: string;
  dirty: boolean;
}

interface GradeHistoryEntry {
  id: string;
  previousT1: number | null;
  previousT2: number | null;
  previousT3: number | null;
  newT1: number | null;
  newT2: number | null;
  newT3: number | null;
  previousAnnualAverage: number;
  newAnnualAverage: number;
  reason: string | null;
  changedAt: string;
  changedBy: { id: string; name: string } | null;
}

function toInputStr(v: number | null): string {
  if (v === null || v === undefined) return "";
  return String(v).replace(".", ",");
}

function GradesContent() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string }>>([]);
  const [classFilter, setClassFilter] = useState(searchParams.get("classId") ?? "ALL");
  const [subjectFilter, setSubjectFilter] = useState(searchParams.get("subjectId") ?? "ALL");
  const [studentIdFilter, setStudentIdFilter] = useState(searchParams.get("studentId") ?? "");
  const [search, setSearch] = useState("");

  const [grades, setGrades] = useState<GradeRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftValues>>({});
  const [settings, setSettings] = useState<GradeSettings>({
    schoolName: "COLÉGIO",
    currentSchoolYear: 2026,
    minPassingAverage: 60,
    attentionMinAverage: 50,
    maxTrimesterGrade: 100,
  });
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);

  const [historyModal, setHistoryModal] = useState<{
    open: boolean;
    title: string;
    entries: GradeHistoryEntry[];
    loading: boolean;
  }>({ open: false, title: "", entries: [], loading: false });

  const loadMeta = useCallback(async () => {
    const [clsRes, subRes] = await Promise.all([
      fetch("/api/classes", { cache: "no-store" }),
      fetch("/api/subjects", { cache: "no-store" }),
    ]);
    if (clsRes.ok) {
      const clsJson = await clsRes.json();
      setClasses(clsJson.classes ?? []);
    }
    if (subRes.ok) {
      const subJson = await subRes.json();
      setSubjects(subJson.subjects ?? []);
    }
  }, []);

  const loadGrades = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classFilter !== "ALL") params.set("schoolClassId", classFilter);
      if (subjectFilter !== "ALL") params.set("subjectId", subjectFilter);
      if (studentIdFilter) params.set("studentId", studentIdFilter);
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`/api/grades?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        const rows: GradeRow[] = json.grades ?? [];
        setGrades(rows);
        if (json.settings) setSettings(json.settings);
        const nextDrafts: Record<string, DraftValues> = {};
        for (const row of rows) {
          nextDrafts[row.id] = {
            t1: toInputStr(row.trimester1),
            t2: toInputStr(row.trimester2),
            t3: toInputStr(row.trimester3),
            dirty: false,
          };
        }
        setDrafts(nextDrafts);
      }
    } finally {
      setLoading(false);
    }
  }, [classFilter, subjectFilter, studentIdFilter, search]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const timer = setTimeout(loadGrades, 160);
    return () => clearTimeout(timer);
  }, [loadGrades]);

  const updateDraft = (rowId: string, field: "t1" | "t2" | "t3", value: string) => {
    setDrafts((prev) => {
      const current = prev[rowId] ?? { t1: "", t2: "", t3: "", dirty: false };
      return {
        ...prev,
        [rowId]: { ...current, [field]: value, dirty: true },
      };
    });
  };

  const saveRows = async (rowsToSave: GradeRow[]) => {
    const items = rowsToSave.map((row) => {
      const d = drafts[row.id];
      return {
        studentId: row.studentId,
        schoolClassId: row.schoolClassId,
        subjectId: row.subjectId,
        trimester1: parseGradeInput(d?.t1),
        trimester2: parseGradeInput(d?.t2),
        trimester3: parseGradeInput(d?.t3),
      };
    });

    const res = await secureFetch("/api/grades", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast({
        tone: "error",
        title: "Não foi possível salvar as notas",
        description: json.error ?? "Verifique os valores digitados.",
      });
      return false;
    }

    showToast({
      tone: "success",
      title: "Notas salvas com sucesso",
      description: "Média final e média anual foram recalculadas automaticamente.",
    });
    await loadGrades();
    return true;
  };

  const handleSaveOne = async (row: GradeRow) => {
    setSavingId(row.id);
    try {
      await saveRows([row]);
    } finally {
      setSavingId(null);
    }
  };

  const dirtyEditableRows = grades.filter((g) => g.canEdit && drafts[g.id]?.dirty);

  const handleSaveAll = async () => {
    if (dirtyEditableRows.length === 0) return;
    setSavingAll(true);
    try {
      await saveRows(dirtyEditableRows);
    } finally {
      setSavingAll(false);
    }
  };

  const openHistory = async (row: GradeRow) => {
    setHistoryModal({
      open: true,
      title: `${row.student.fullName} — ${row.subject.name}`,
      entries: [],
      loading: true,
    });
    try {
      const res = await fetch(`/api/grades/${row.id}/history`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setHistoryModal((prev) => ({
          ...prev,
          entries: json.history ?? [],
          loading: false,
        }));
      } else {
        setHistoryModal((prev) => ({ ...prev, loading: false }));
      }
    } catch {
      setHistoryModal((prev) => ({ ...prev, loading: false }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Notas e médias
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Média final = soma dos 3 trimestres. Média anual = média final ÷ 3 (com duas casas
            decimais). Meta mínima configurada:{" "}
            <strong className="text-ink">{formatGradePtBr(settings.minPassingAverage)}</strong>.
          </p>
        </div>

        {dirtyEditableRows.length > 0 ? (
          <button
            type="button"
            disabled={savingAll}
            onClick={handleSaveAll}
            className="btn-primary"
          >
            <Save className="h-4 w-4" />
            {savingAll
              ? "Salvando alterações..."
              : `Salvar todas (${dirtyEditableRows.length})`}
          </button>
        ) : null}
      </div>

      {/* Legenda de indicadores */}
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface px-4 py-3 text-xs text-ink-secondary">
        <span className="font-semibold text-ink">Indicadores automáticos:</span>
        <span className="inline-flex items-center gap-1.5">
          <StatusBadge label="Aprovado" tone="positive" />
          Média anual ≥ {formatGradePtBr(settings.minPassingAverage)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <StatusBadge label="Em atenção" tone="attention" />
          De {formatGradePtBr(settings.attentionMinAverage)} até{" "}
          {formatGradePtBr(settings.minPassingAverage - 0.01)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <StatusBadge label="Abaixo da média" tone="danger" />
          Menor que {formatGradePtBr(settings.attentionMinAverage)}
        </span>
      </div>

      {/* Filtros */}
      <div className="card-surface p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label htmlFor="grade-search" className="field-label">Buscar aluno</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="grade-search"
                type="search"
                value={search}
                onChange={(e) => {
                  setStudentIdFilter("");
                  setSearch(e.target.value);
                }}
                placeholder="Nome ou matrícula..."
                className="input-field pl-9"
              />
            </div>
          </div>

          <div className="md:col-span-4">
            <label htmlFor="grade-class" className="field-label">Turma</label>
            <select
              id="grade-class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todas as turmas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="grade-subject" className="field-label">Disciplina</label>
            <select
              id="grade-subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todas as disciplinas</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        </div>
        {studentIdFilter ? (
          <div className="mt-3 flex items-center justify-between border-t border-line pt-2 text-xs text-ink-muted">
            <span>Exibindo apenas o aluno selecionado pelo perfil.</span>
            <button
              type="button"
              onClick={() => setStudentIdFilter("")}
              className="font-semibold text-brand hover:underline"
            >
              Mostrar todos os alunos
            </button>
          </div>
        ) : null}
      </div>

      {/* Tabela editável de notas */}
      <div className="card-surface overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-ink-muted">Carregando notas...</div>
        ) : grades.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-muted">
            Nenhuma nota encontrada para os filtros selecionados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th className="px-4 py-3.5">Aluno / Turma</th>
                  <th className="px-4 py-3.5">Disciplina</th>
                  <th className="px-2 py-3.5 text-center">1º Trimestre</th>
                  <th className="px-2 py-3.5 text-center">2º Trimestre</th>
                  <th className="px-2 py-3.5 text-center">3º Trimestre</th>
                  <th className="px-3 py-3.5 text-center">Média final (soma)</th>
                  <th className="px-3 py-3.5 text-center">Média anual</th>
                  <th className="px-3 py-3.5">Situação</th>
                  <th className="px-4 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {grades.map((row) => {
                  const d = drafts[row.id] ?? {
                    t1: toInputStr(row.trimester1),
                    t2: toInputStr(row.trimester2),
                    t3: toInputStr(row.trimester3),
                    dirty: false,
                  };
                  const liveCalc = calculateTrimesterGrades(
                    parseGradeInput(d.t1),
                    parseGradeInput(d.t2),
                    parseGradeInput(d.t3),
                    settings
                  );

                  return (
                    <tr
                      key={row.id}
                      className={d.dirty ? "bg-brand-soft/40" : "hover:bg-subtle"}
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/alunos/${row.student.id}`}
                          className="font-semibold text-ink hover:text-brand hover:underline"
                        >
                          {row.student.fullName}
                        </Link>
                        <p className="text-xs text-ink-muted">
                          {row.schoolClass.name} • Mat. {row.student.registrationNumber}
                        </p>
                      </td>

                      <td className="px-4 py-3">
                        <span className="font-medium text-ink-secondary">{row.subject.name}</span>
                        <p className="text-[11px] text-ink-muted">
                          {row.updatedBy ? `Por ${row.updatedBy.name}` : "Sem lançamentos"}
                        </p>
                      </td>

                      {(["t1", "t2", "t3"] as const).map((field) => (
                        <td key={field} className="px-2 py-3 text-center">
                          {row.canEdit ? (
                            <input
                              type="text"
                              inputMode="decimal"
                              value={d[field]}
                              onChange={(e) => updateDraft(row.id, field, e.target.value)}
                              aria-label={`${field} de ${row.student.fullName} em ${row.subject.name}`}
                              className="w-20 rounded-lg border border-line-strong bg-surface px-2 py-1.5 text-center text-sm font-medium tabular-nums text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                            />
                          ) : (
                            <span className="inline-flex items-center gap-1 tabular-nums text-ink-secondary">
                              {d[field] || "—"}
                            </span>
                          )}
                        </td>
                      ))}

                      <td className="px-3 py-3 text-center font-semibold tabular-nums text-ink">
                        {formatPointsPtBr(liveCalc.finalSum)} pts
                      </td>

                      <td className="px-3 py-3 text-center text-base font-bold tabular-nums text-ink">
                        {formatGradePtBr(liveCalc.annualAverage)}
                      </td>

                      <td className="px-3 py-3">
                        <StatusBadge
                          label={GRADE_STATUS_LABELS[liveCalc.status] ?? liveCalc.status}
                          tone={GRADE_STATUS_TONES[liveCalc.status] ?? "neutral"}
                        />
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {row.canEdit ? (
                            <button
                              type="button"
                              disabled={!d.dirty || savingId === row.id}
                              onClick={() => handleSaveOne(row)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                d.dirty
                                  ? "bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                                  : "border border-line bg-subtle text-ink-muted"
                              }`}
                            >
                              <Save className="h-3.5 w-3.5" />
                              {savingId === row.id ? "Salvando" : "Salvar"}
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-subtle px-2 py-1 text-[11px] font-medium text-ink-muted">
                              <Lock className="h-3 w-3" />
                              Consulta
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => openHistory(row)}
                            className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-subtle"
                          >
                            <History className="h-3.5 w-3.5" />
                            Histórico
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de histórico de alterações de nota */}
      {historyModal.open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl border border-line bg-surface shadow-elevated">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Histórico de alterações de nota
                </h2>
                <p className="text-xs text-ink-muted">{historyModal.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModal((prev) => ({ ...prev, open: false }))}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-secondary hover:bg-subtle"
              >
                <X className="h-4 w-4" />
                Fechar
              </button>
            </div>
            <div className="p-6">
              {historyModal.loading ? (
                <p className="text-center text-sm text-ink-muted">Carregando histórico...</p>
              ) : historyModal.entries.length === 0 ? (
                <p className="text-center text-sm text-ink-muted">
                  Nenhuma alteração registrada após o lançamento inicial desta nota.
                </p>
              ) : (
                <div className="space-y-3">
                  {historyModal.entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-line bg-canvas p-4 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                        <span className="font-semibold text-ink">
                          Alterado por {entry.changedBy?.name ?? "Sistema"}
                        </span>
                        <span>{formatDateTimePtBr(entry.changedAt)}</span>
                      </div>
                      <p className="mt-2 text-xs text-ink-secondary">
                        Antes: {formatPointsPtBr(entry.previousT1)} /{" "}
                        {formatPointsPtBr(entry.previousT2)} /{" "}
                        {formatPointsPtBr(entry.previousT3)} (Média:{" "}
                        {formatGradePtBr(entry.previousAnnualAverage)})
                      </p>
                      <p className="mt-1 text-xs font-semibold text-ink">
                        Depois: {formatPointsPtBr(entry.newT1)} / {formatPointsPtBr(entry.newT2)} /{" "}
                        {formatPointsPtBr(entry.newT3)} (Média:{" "}
                        {formatGradePtBr(entry.newAnnualAverage)})
                      </p>
                      {entry.reason ? (
                        <p className="mt-1.5 text-xs text-ink-muted">Motivo: {entry.reason}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function GradesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Carregando notas...</div>}>
      <GradesContent />
    </Suspense>
  );
}
