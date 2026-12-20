"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search, UserPlus, Eye, Filter } from "lucide-react";
import {
  STUDENT_STATUSES,
  STUDENT_STATUS_LABELS,
  STUDENT_STATUS_TONES,
} from "@/lib/constants";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StudentFormModal } from "@/components/students/StudentFormModal";

interface StudentRow {
  id: string;
  fullName: string;
  registrationNumber: string;
  email?: string | null;
  status: string;
  currentClass: { id: string; name: string; shift: string } | null;
  occurrenceCount: number;
  isDemo: boolean;
}

interface ClassOption {
  id: string;
  name: string;
  schoolYear: number;
}

function StudentsContent() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") ?? "";
  const initialStatus = searchParams.get("status") ?? "ALL";
  const openNewFromQuery = searchParams.get("novo") === "1";

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [canCreateStudent, setCanCreateStudent] = useState(false);

  const [search, setSearch] = useState(initialSearch);
  const [classFilter, setClassFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearch(searchParams.get("search") ?? "");
    const paramStatus = searchParams.get("status");
    if (paramStatus) setStatusFilter(paramStatus);
  }, [searchParams]);

  const loadMeta = useCallback(async () => {
    try {
      const [clsRes, meRes] = await Promise.all([
        fetch("/api/classes", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      if (clsRes.ok) {
        const clsJson = await clsRes.json();
        setClasses(clsJson.classes ?? []);
      }
      if (meRes.ok) {
        const meJson = await meRes.json();
        const perms: string[] = meJson.user?.permissions ?? [];
        const allowed = meJson.user?.role === "ADMIN" || perms.includes("students.write");
        setCanCreateStudent(allowed);
        if (allowed && openNewFromQuery) setModalOpen(true);
      }
    } catch {
      // noop
    }
  }, [openNewFromQuery]);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (classFilter !== "ALL") params.set("classId", classFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);

      const res = await fetch(`/api/students?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Não foi possível carregar os alunos.");
        setStudents([]);
        return;
      }
      setStudents(data.students ?? []);
    } catch {
      setError("Falha de conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  }, [search, classFilter, statusFilter]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadStudents();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadStudents]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Alunos</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Pesquise por nome ou matrícula e clique em &quot;Visualizar&quot; para abrir o perfil
            completo do aluno.
          </p>
        </div>

        {canCreateStudent ? (
          <button type="button" onClick={() => setModalOpen(true)} className="btn-primary">
            <UserPlus className="h-4 w-4" />
            Adicionar aluno
          </button>
        ) : null}
      </div>

      {/* Filtros */}
      <div className="card-surface p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <label htmlFor="student-search" className="field-label">
              Pesquisar por nome ou matrícula
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="student-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ex.: Lucas Gabriel ou 20260002"
                className="input-field pl-9"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="student-class-filter" className="field-label">
              Turma
            </label>
            <select
              id="student-class-filter"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todas as turmas</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="student-status-filter" className="field-label">
              Situação
            </label>
            <select
              id="student-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todas as situações</option>
              {STUDENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {STUDENT_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {(search || classFilter !== "ALL" || statusFilter !== "ALL") ? (
          <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5" />
              {students.length} aluno(s) encontrado(s)
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setClassFilter("ALL");
                setStatusFilter("ALL");
              }}
              className="font-semibold text-brand hover:underline"
            >
              Limpar filtros
            </button>
          </div>
        ) : null}
      </div>

      {/* Tabela de alunos */}
      <div className="card-surface overflow-hidden">
        {error ? (
          <div className="p-8 text-center text-sm font-medium text-danger">{error}</div>
        ) : loading ? (
          <div className="p-8 text-center text-sm text-ink-muted">Carregando lista de alunos...</div>
        ) : students.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-ink-secondary">Nenhum aluno encontrado.</p>
            <p className="mt-1 text-xs text-ink-muted">
              Tente alterar a pesquisa ou limpar os filtros selecionados.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th className="px-5 py-3.5">Nome completo</th>
                  <th className="px-5 py-3.5">Matrícula</th>
                  <th className="px-5 py-3.5">Turma</th>
                  <th className="px-5 py-3.5">Situação</th>
                  <th className="px-5 py-3.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {students.map((student) => (
                  <tr
                    key={student.id}
                    className="transition-colors hover:bg-subtle"
                  >
                    <td className="px-5 py-3.5 font-medium text-ink">
                      <Link href={`/alunos/${student.id}`} className="hover:text-brand hover:underline">
                        {student.fullName}
                      </Link>
                      {student.email ? (
                        <p className="text-xs font-normal text-ink-muted">{student.email}</p>
                      ) : null}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-ink-secondary">
                      {student.registrationNumber}
                    </td>
                    <td className="px-5 py-3.5 text-ink-secondary">
                      {student.currentClass?.name ?? "Sem turma"}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge
                        label={STUDENT_STATUS_LABELS[student.status] ?? student.status}
                        tone={STUDENT_STATUS_TONES[student.status] ?? "neutral"}
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/alunos/${student.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand-border hover:bg-brand-soft hover:text-brand"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Visualizar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <StudentFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={loadStudents}
        classes={classes}
      />
    </div>
  );
}

export default function StudentsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Carregando alunos...</div>}>
      <StudentsContent />
    </Suspense>
  );
}
