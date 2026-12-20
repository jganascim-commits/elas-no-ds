"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Users, ClipboardList, Plus, ArrowRight, X, Save } from "lucide-react";
import { SHIFT_LABELS, SHIFTS } from "@/lib/constants";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { secureFetch } from "@/lib/secureFetch";

interface ClassSummary {
  id: string;
  name: string;
  gradeLevel: string;
  schoolYear: number;
  shift: string;
  studentCount: number;
  occurrenceCount: number;
  subjects: Array<{ id: string; name: string; code: string }>;
  teachers: Array<{ id: string; name: string; specialty: string; initials: string }>;
}

export default function ClassesPage() {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState("");
  const [gradeLevel, setGradeLevel] = useState("");
  const [schoolYear, setSchoolYear] = useState("2026");
  const [shift, setShift] = useState("MANHA");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    setLoading(true);
    try {
      const [clsRes, meRes] = await Promise.all([
        fetch("/api/classes", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      if (clsRes.ok) {
        const json = await clsRes.json();
        setClasses(json.classes ?? []);
      }
      if (meRes.ok) {
        const meJson = await meRes.json();
        setCanManage(
          meJson.user?.role === "ADMIN" || meJson.user?.permissions?.includes("classes.manage")
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSaving(true);
    try {
      const res = await secureFetch("/api/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          gradeLevel: gradeLevel.trim(),
          schoolYear: Number(schoolYear),
          shift,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error ?? "Não foi possível criar a turma.");
        return;
      }
      showToast({
        tone: "success",
        title: "Turma criada com sucesso",
        description: `${name.trim()} já está disponível para enturmação.`,
      });
      setCreateOpen(false);
      setName("");
      setGradeLevel("");
      loadClasses();
    } catch {
      setErrorMessage("Falha de conexão com o servidor.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Turmas</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Abra uma turma para ver a lista completa de alunos, professores responsáveis, notas e
            ocorrências.
          </p>
        </div>

        {canManage ? (
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            Criar turma
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-56 animate-pulse rounded-xl bg-subtle-hover" />
          ))}
        </div>
      ) : classes.length === 0 ? (
        <div className="card-surface p-10 text-center">
          <p className="text-sm font-semibold text-ink-secondary">Nenhuma turma disponível.</p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {classes.map((cls) => (
            <div key={cls.id} className="card-surface flex flex-col justify-between p-6">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-bold text-ink">{cls.name}</h2>
                      <p className="text-xs text-ink-muted">
                        {cls.gradeLevel} • Ano letivo {cls.schoolYear}
                      </p>
                    </div>
                  </div>
                  <StatusBadge label={SHIFT_LABELS[cls.shift] ?? cls.shift} tone="brand" />
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-line bg-canvas px-3.5 py-2.5">
                    <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      <Users className="h-3.5 w-3.5" />
                      Alunos
                    </p>
                    <p className="mt-0.5 font-display text-xl font-bold text-ink">
                      {cls.studentCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-line bg-canvas px-3.5 py-2.5">
                    <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      <ClipboardList className="h-3.5 w-3.5" />
                      Registros
                    </p>
                    <p className="mt-0.5 font-display text-xl font-bold text-ink">
                      {cls.occurrenceCount}
                    </p>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Disciplinas ({cls.subjects.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {cls.subjects.length === 0 ? (
                      <span className="text-xs text-ink-muted">Nenhuma disciplina vinculada</span>
                    ) : (
                      cls.subjects.map((sub) => (
                        <span
                          key={sub.id}
                          className="rounded-md border border-line bg-subtle px-2 py-0.5 text-xs font-medium text-ink-secondary"
                        >
                          {sub.name}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Professores responsáveis ({cls.teachers.length})
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    {cls.teachers.length === 0
                      ? "Nenhum professor vinculado ainda."
                      : cls.teachers.map((t) => t.name).join(", ")}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                <Link href={`/turmas/${cls.id}`} className="btn-primary flex-1">
                  Abrir turma
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href={`/notas?classId=${cls.id}`} className="btn-secondary">
                  Notas
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-line bg-surface shadow-elevated">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <h2 className="font-display text-lg font-bold text-ink">Criar nova turma</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-secondary hover:bg-subtle"
              >
                <X className="h-4 w-4" />
                Fechar
              </button>
            </div>
            <form onSubmit={handleCreateClass} className="space-y-4 p-6">
              {errorMessage ? (
                <div className="rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
                  {errorMessage}
                </div>
              ) : null}
              <div>
                <label htmlFor="cls-name" className="field-label">Nome da turma</label>
                <input
                  id="cls-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: 6º Ano C"
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="cls-grade" className="field-label">Série</label>
                <input
                  id="cls-grade"
                  type="text"
                  required
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(e.target.value)}
                  placeholder="Ex.: 6º Ano"
                  className="input-field"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cls-year" className="field-label">Ano letivo</label>
                  <input
                    id="cls-year"
                    type="number"
                    required
                    value={schoolYear}
                    onChange={(e) => setSchoolYear(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label htmlFor="cls-shift" className="field-label">Turno</label>
                  <select
                    id="cls-shift"
                    value={shift}
                    onChange={(e) => setShift(e.target.value)}
                    className="input-field"
                  >
                    {SHIFTS.map((sh) => (
                      <option key={sh} value={sh}>
                        {SHIFT_LABELS[sh]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
                <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  <Save className="h-4 w-4" />
                  {saving ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
