"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  PlusCircle,
  Search,
  Filter,
  ExternalLink,
  AlertTriangle,
  Award,
  ClipboardList,
  Clock,
  User,
} from "lucide-react";
import {
  OCCURRENCE_TYPES,
  OCCURRENCE_TYPE_LABELS,
  OCCURRENCE_STATUSES,
  OCCURRENCE_STATUS_LABELS,
  STUDENT_STATUS_LABELS,
  STUDENT_STATUS_TONES,
} from "@/lib/constants";
import { getInitials } from "@/lib/formatters";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  OccurrenceTimeline,
  type OccurrenceItem,
} from "@/components/occurrences/OccurrenceTimeline";
import {
  OccurrenceModal,
  type EditableOccurrence,
} from "@/components/occurrences/OccurrenceModal";

interface ClassOption {
  id: string;
  name: string;
}

interface StudentListItem {
  id: string;
  fullName: string;
  registrationNumber: string;
  status: string;
  currentClass: { id: string; name: string } | null;
}

function OccurrencesContent() {
  const searchParams = useSearchParams();
  const initialClassId = searchParams.get("classId") ?? "ALL";
  const initialStudentId = searchParams.get("studentId") ?? "";
  const openNewFromQuery = searchParams.get("nova") === "1";

  const [occurrences, setOccurrences] = useState<OccurrenceItem[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState(initialClassId);
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [onlyWithRecords, setOnlyWithRecords] = useState(false);

  const [selectedStudentId, setSelectedStudentId] = useState(initialStudentId);
  const [modalOpen, setModalOpen] = useState(openNewFromQuery);
  const [editingOcc, setEditingOcc] = useState<EditableOccurrence | null>(null);

  const loadStudentsAndClasses = useCallback(async () => {
    const [clsRes, stRes] = await Promise.all([
      fetch("/api/classes", { cache: "no-store" }),
      fetch("/api/students", { cache: "no-store" }),
    ]);
    if (clsRes.ok) {
      const clsJson = await clsRes.json();
      setClasses(clsJson.classes ?? []);
    }
    if (stRes.ok) {
      const stJson = await stRes.json();
      setStudents(stJson.students ?? []);
    }
  }, []);

  const loadOccurrences = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classFilter !== "ALL") params.set("classId", classFilter);
      if (typeFilter !== "ALL") params.set("type", typeFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);

      const res = await fetch(`/api/occurrences?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setOccurrences(json.occurrences ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [classFilter, typeFilter, statusFilter, startDate, endDate]);

  useEffect(() => {
    loadStudentsAndClasses();
  }, [loadStudentsAndClasses]);

  useEffect(() => {
    const timer = setTimeout(loadOccurrences, 120);
    return () => clearTimeout(timer);
  }, [loadOccurrences]);

  // Agrupar ocorrências filtradas por aluno
  const occurrencesByStudent = useMemo(() => {
    const grouped = new Map<string, OccurrenceItem[]>();
    for (const occ of occurrences) {
      const list = grouped.get(occ.studentId) ?? [];
      list.push(occ);
      grouped.set(occ.studentId, list);
    }
    return grouped;
  }, [occurrences]);

  const hasOccurrenceCriteria =
    typeFilter !== "ALL" || statusFilter !== "ALL" || Boolean(startDate) || Boolean(endDate);

  // Lista lateral de alunos filtrada e ordenada (com registros mais recentes primeiro)
  const visibleStudents = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    const filtered = students.filter((student) => {
      if (classFilter !== "ALL" && student.currentClass?.id !== classFilter) {
        return false;
      }

      const studentOccs = occurrencesByStudent.get(student.id) ?? [];

      if ((onlyWithRecords || hasOccurrenceCriteria) && studentOccs.length === 0) {
        return false;
      }

      if (normalizedSearch) {
        const matchesStudent =
          student.fullName.toLowerCase().includes(normalizedSearch) ||
          student.registrationNumber.toLowerCase().includes(normalizedSearch);
        const matchesOccurrence = studentOccs.some(
          (occ) =>
            occ.description.toLowerCase().includes(normalizedSearch) ||
            (occ.additionalNotes ?? "").toLowerCase().includes(normalizedSearch)
        );
        if (!matchesStudent && !matchesOccurrence) {
          return false;
        }
      }

      return true;
    });

    return filtered.sort((a, b) => {
      const aOccs = occurrencesByStudent.get(a.id) ?? [];
      const bOccs = occurrencesByStudent.get(b.id) ?? [];
      if (aOccs.length > 0 && bOccs.length === 0) return -1;
      if (aOccs.length === 0 && bOccs.length > 0) return 1;
      if (aOccs.length > 0 && bOccs.length > 0) {
        const aLatest = new Date(aOccs[0].occurredAt).getTime();
        const bLatest = new Date(bOccs[0].occurredAt).getTime();
        if (bLatest !== aLatest) return bLatest - aLatest;
      }
      return a.fullName.localeCompare(b.fullName, "pt-BR");
    });
  }, [students, classFilter, search, onlyWithRecords, hasOccurrenceCriteria, occurrencesByStudent]);

  // Manter sempre um aluno válido selecionado quando a lista mudar
  useEffect(() => {
    if (visibleStudents.length === 0) {
      setSelectedStudentId("");
      return;
    }
    const stillVisible = visibleStudents.some((s) => s.id === selectedStudentId);
    if (!stillVisible) {
      setSelectedStudentId(visibleStudents[0].id);
    }
  }, [visibleStudents, selectedStudentId]);

  const selectedStudent = useMemo(
    () => visibleStudents.find((s) => s.id === selectedStudentId) ?? null,
    [visibleStudents, selectedStudentId]
  );

  const selectedStudentOccurrences = useMemo(() => {
    if (!selectedStudent) return [];
    const list = occurrencesByStudent.get(selectedStudent.id) ?? [];
    const normalizedSearch = search.trim().toLowerCase();
    if (!normalizedSearch) return list;
    const matchesStudentName =
      selectedStudent.fullName.toLowerCase().includes(normalizedSearch) ||
      selectedStudent.registrationNumber.toLowerCase().includes(normalizedSearch);
    if (matchesStudentName) return list;
    return list.filter(
      (occ) =>
        occ.description.toLowerCase().includes(normalizedSearch) ||
        (occ.additionalNotes ?? "").toLowerCase().includes(normalizedSearch)
    );
  }, [selectedStudent, occurrencesByStudent, search]);

  const selectedStats = useMemo(() => {
    const warnings = selectedStudentOccurrences.filter(
      (o) =>
        o.type === "ADVERTENCIA_VERBAL" ||
        o.type === "ADVERTENCIA_ESCRITA" ||
        o.type === "SUSPENSAO"
    ).length;
    const pending = selectedStudentOccurrences.filter(
      (o) => o.status === "ABERTA" || o.status === "EM_ACOMPANHAMENTO"
    ).length;
    const praises = selectedStudentOccurrences.filter((o) => o.type === "ELOGIO").length;
    return {
      total: selectedStudentOccurrences.length,
      warnings,
      pending,
      praises,
    };
  }, [selectedStudentOccurrences]);

  const hasActiveFilters =
    Boolean(search) ||
    classFilter !== "ALL" ||
    typeFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    onlyWithRecords;

  const clearFilters = () => {
    setSearch("");
    setClassFilter("ALL");
    setTypeFilter("ALL");
    setStatusFilter("ALL");
    setStartDate("");
    setEndDate("");
    setOnlyWithRecords(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Registro de ocorrências
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Selecione um aluno na lista à esquerda para consultar ou adicionar ocorrências
            individualmente, sem misturar os registros de outros alunos.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingOcc(null);
            setModalOpen(true);
          }}
          className="btn-primary"
        >
          <PlusCircle className="h-4 w-4" />
          + Adicionar registro
        </button>
      </div>

      {/* Filtros */}
      <div className="card-surface p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="occ-search" className="field-label">
              Buscar aluno ou registro
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="occ-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nome, matrícula ou texto..."
                className="input-field pl-9"
              />
            </div>
          </div>

          <div>
            <label htmlFor="occ-class" className="field-label">
              Turma
            </label>
            <select
              id="occ-class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="occ-type-filter" className="field-label">
              Tipo
            </label>
            <select
              id="occ-type-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todos os tipos</option>
              {OCCURRENCE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {OCCURRENCE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="occ-status-filter" className="field-label">
              Situação
            </label>
            <select
              id="occ-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Todas</option>
              {OCCURRENCE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {OCCURRENCE_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="occ-start" className="field-label">
              A partir de
            </label>
            <input
              id="occ-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input-field"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink-secondary">
            <input
              type="checkbox"
              checked={onlyWithRecords}
              onChange={(e) => setOnlyWithRecords(e.target.checked)}
              className="h-4 w-4 rounded border-line-strong text-brand focus:ring-brand/30"
            />
            Mostrar somente alunos com registros
          </label>

          <div className="flex flex-wrap items-center gap-3 text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5" />
              {visibleStudents.length} aluno(s) • {occurrences.length} registro(s) no filtro
            </span>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="font-semibold text-brand hover:underline"
              >
                Limpar filtros
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Layout em 2 colunas: Lista de alunos à esquerda + Quadro individual à direita */}
      {loading && students.length === 0 ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-xl bg-subtle-hover lg:col-span-4 xl:col-span-3" />
          <div className="h-96 animate-pulse rounded-xl bg-subtle-hover lg:col-span-8 xl:col-span-9" />
        </div>
      ) : visibleStudents.length === 0 ? (
        <div className="card-surface p-10 text-center">
          <p className="text-sm font-semibold text-ink-secondary">
            Nenhum aluno encontrado para os filtros selecionados.
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Ajuste os filtros ou clique em &quot;Limpar filtros&quot; para visualizar todos os
            alunos disponíveis.
          </p>
          {hasActiveFilters ? (
            <button type="button" onClick={clearFilters} className="btn-secondary mt-4">
              Limpar filtros
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* Coluna esquerda: Alunos */}
          <section className="card-surface overflow-hidden lg:col-span-4 xl:col-span-3">
            <div className="border-b border-line bg-subtle/60 px-4 py-3">
              <h2 className="text-sm font-semibold text-ink">
                Alunos ({visibleStudents.length})
              </h2>
              <p className="text-[11px] text-ink-muted">
                Clique em um aluno para ver seus registros
              </p>
            </div>

            <div className="max-h-[70vh] divide-y divide-line overflow-y-auto">
              {visibleStudents.map((student) => {
                const isSelected = student.id === selectedStudent?.id;
                const studentOccs = occurrencesByStudent.get(student.id) ?? [];
                const pendingCount = studentOccs.filter(
                  (o) => o.status === "ABERTA" || o.status === "EM_ACOMPANHAMENTO"
                ).length;

                return (
                  <button
                    key={student.id}
                    type="button"
                    onClick={() => setSelectedStudentId(student.id)}
                    className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors ${
                      isSelected
                        ? "border-l-4 border-l-brand bg-brand-soft"
                        : "border-l-4 border-l-transparent hover:bg-subtle"
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isSelected
                          ? "bg-blue-700 text-white dark:bg-blue-600"
                          : "bg-subtle text-ink-secondary"
                      }`}
                    >
                      {getInitials(student.fullName)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-sm font-semibold ${
                          isSelected ? "text-brand" : "text-ink"
                        }`}
                      >
                        {student.fullName}
                      </p>
                      <p className="truncate text-xs text-ink-muted">
                        {student.currentClass?.name ?? "Sem turma"} • Mat.{" "}
                        {student.registrationNumber}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <StatusBadge
                          label={
                            studentOccs.length === 0
                              ? "Sem registros"
                              : studentOccs.length === 1
                                ? "1 registro"
                                : `${studentOccs.length} registros`
                          }
                          tone={studentOccs.length > 0 ? "brand" : "neutral"}
                        />
                        {pendingCount > 0 ? (
                          <StatusBadge
                            label={
                              pendingCount === 1
                                ? "1 pendente"
                                : `${pendingCount} pendentes`
                            }
                            tone="attention"
                          />
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Coluna direita: Quadro individual do aluno selecionado */}
          <section className="space-y-4 lg:col-span-8 xl:col-span-9">
            {selectedStudent ? (
              <>
                <div className="card-surface p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft font-display text-base font-bold text-brand ring-1 ring-brand-border">
                        {getInitials(selectedStudent.fullName)}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-xl font-bold text-ink">
                            {selectedStudent.fullName}
                          </h2>
                          <StatusBadge
                            label={
                              STUDENT_STATUS_LABELS[selectedStudent.status] ??
                              selectedStudent.status
                            }
                            tone={STUDENT_STATUS_TONES[selectedStudent.status] ?? "neutral"}
                          />
                        </div>
                        <p className="mt-0.5 text-sm text-ink-muted">
                          {selectedStudent.currentClass?.name ?? "Sem turma"} • Matrícula{" "}
                          <span className="font-mono font-medium">
                            {selectedStudent.registrationNumber}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/alunos/${selectedStudent.id}`}
                        className="btn-secondary"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Abrir perfil completo
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingOcc(null);
                          setModalOpen(true);
                        }}
                        className="btn-primary"
                      >
                        <PlusCircle className="h-4 w-4" />
                        + Adicionar registro
                      </button>
                    </div>
                  </div>

                  {/* Mini-indicadores exclusivos do aluno selecionado */}
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                        <ClipboardList className="h-3.5 w-3.5" />
                        Total de registros
                      </p>
                      <p className="mt-1 font-display text-2xl font-bold text-ink">
                        {selectedStats.total}
                      </p>
                    </div>
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                        <AlertTriangle className="h-3.5 w-3.5 text-danger" />
                        Advertências / susp.
                      </p>
                      <p className="mt-1 font-display text-2xl font-bold text-danger">
                        {selectedStats.warnings}
                      </p>
                    </div>
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                        <Clock className="h-3.5 w-3.5 text-attention" />
                        Pendentes / acomp.
                      </p>
                      <p className="mt-1 font-display text-2xl font-bold text-attention">
                        {selectedStats.pending}
                      </p>
                    </div>
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                        <Award className="h-3.5 w-3.5 text-positive" />
                        Elogios
                      </p>
                      <p className="mt-1 font-display text-2xl font-bold text-positive">
                        {selectedStats.praises}
                      </p>
                    </div>
                  </div>
                </div>

                {loading ? (
                  <div className="space-y-3">
                    {[1, 2].map((k) => (
                      <div
                        key={k}
                        className="h-32 animate-pulse rounded-xl bg-subtle-hover"
                      />
                    ))}
                  </div>
                ) : selectedStudentOccurrences.length === 0 ? (
                  <div className="card-surface p-10 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-subtle text-ink-muted">
                      <User className="h-5 w-5" />
                    </div>
                    <p className="mt-3 text-sm font-semibold text-ink">
                      {selectedStudent.fullName} ainda não possui registros neste filtro.
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      Clique abaixo para adicionar uma anotação pedagógica, advertência ou elogio
                      para este aluno.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOcc(null);
                        setModalOpen(true);
                      }}
                      className="btn-primary mt-4"
                    >
                      <PlusCircle className="h-4 w-4" />
                      Adicionar primeiro registro
                    </button>
                  </div>
                ) : (
                  <OccurrenceTimeline
                    occurrences={selectedStudentOccurrences}
                    showStudentLink={false}
                    onEdit={(occ) => {
                      setEditingOcc({
                        id: occ.id,
                        studentId: selectedStudent.id,
                        studentName: selectedStudent.fullName,
                        type: occ.type,
                        occurredAt: occ.occurredAt,
                        description: occ.description,
                        additionalNotes: occ.additionalNotes,
                        status: occ.status,
                      });
                      setModalOpen(true);
                    }}
                  />
                )}
              </>
            ) : null}
          </section>
        </div>
      )}

      <OccurrenceModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingOcc(null);
        }}
        onSaved={() => {
          loadOccurrences();
        }}
        fixedStudent={
          !editingOcc && selectedStudent
            ? {
                id: selectedStudent.id,
                fullName: selectedStudent.fullName,
                registrationNumber: selectedStudent.registrationNumber,
                className: selectedStudent.currentClass?.name,
              }
            : null
        }
        students={students.map((s) => ({
          id: s.id,
          fullName: s.fullName,
          registrationNumber: s.registrationNumber,
          className: s.currentClass?.name,
        }))}
        editingOccurrence={editingOcc}
      />
    </div>
  );
}

export default function OccurrencesPage() {
  return (
    <Suspense
      fallback={<div className="p-8 text-sm text-ink-muted">Carregando registros...</div>}
    >
      <OccurrencesContent />
    </Suspense>
  );
}
