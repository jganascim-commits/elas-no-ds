"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  UserPlus,
  UserMinus,
  Eye,
  GraduationCap,
  ClipboardList,
  Plus,
  Trash2,
} from "lucide-react";
import {
  SHIFT_LABELS,
  STUDENT_STATUS_LABELS,
  STUDENT_STATUS_TONES,
  GRADE_STATUS_LABELS,
  GRADE_STATUS_TONES,
} from "@/lib/constants";
import { formatGradePtBr } from "@/lib/grades";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { secureFetch } from "@/lib/secureFetch";

interface ClassDetailResponse {
  schoolClass: {
    id: string;
    name: string;
    gradeLevel: string;
    schoolYear: number;
    shift: string;
    assignments: Array<{
      id: string;
      teacherId: string;
      teacherName: string;
      teacherSpecialty: string;
      subjectId: string;
      subjectName: string;
    }>;
    students: Array<{
      enrollmentId: string;
      id: string;
      fullName: string;
      registrationNumber: string;
      status: string;
      overallAverage: number | null;
      averageStatus: string | null;
      occurrenceCount: number;
    }>;
  };
  availableStudents: Array<{ id: string; fullName: string; registrationNumber: string }>;
  allTeachers: Array<{ id: string; name: string; specialty: string }>;
  allSubjects: Array<{ id: string; name: string }>;
}

export default function ClassDetailPage() {
  const params = useParams<{ id: string }>();
  const { showToast } = useToast();

  const [data, setData] = useState<ClassDetailResponse | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");

  const [removingStudent, setRemovingStudent] = useState<{
    enrollmentId: string;
    fullName: string;
  } | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const loadClass = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, meRes] = await Promise.all([
        fetch(`/api/classes/${params.id}`, { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível carregar a turma.");
        setData(null);
        return;
      }
      setData(json);
      if (meRes.ok) {
        const meJson = await meRes.json();
        setIsAdmin(meJson.user?.role === "ADMIN");
      }
      if (json.availableStudents?.length > 0 && !selectedStudentId) {
        setSelectedStudentId(json.availableStudents[0].id);
      }
      if (json.allTeachers?.length > 0 && !selectedTeacherId) {
        setSelectedTeacherId(json.allTeachers[0].id);
      }
      if (json.allSubjects?.length > 0 && !selectedSubjectId) {
        setSelectedSubjectId(json.allSubjects[0].id);
      }
    } catch {
      setError("Falha de conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  }, [params.id, selectedStudentId, selectedTeacherId, selectedSubjectId]);

  useEffect(() => {
    loadClass();
  }, [loadClass]);

  const handleAddStudent = async () => {
    if (!selectedStudentId) return;
    setActionLoading(true);
    try {
      const res = await secureFetch(`/api/classes/${params.id}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: selectedStudentId }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast({ tone: "error", title: "Não foi possível adicionar", description: json.error });
        return;
      }
      showToast({
        tone: "success",
        title: "Aluno adicionado à turma",
        description: "O histórico anterior foi preservado.",
      });
      setSelectedStudentId("");
      loadClass();
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removingStudent) return;
    if (removeReason.trim().length < 3) {
      showToast({
        tone: "error",
        title: "Informe o motivo",
        description: "É obrigatório informar o motivo para preservar o histórico escolar.",
      });
      return;
    }
    setActionLoading(true);
    try {
      const res = await secureFetch(
        `/api/classes/${params.id}/enrollments/${removingStudent.enrollmentId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endReason: removeReason.trim() }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        showToast({ tone: "error", title: "Erro ao remover aluno", description: json.error });
        return;
      }
      showToast({
        tone: "success",
        title: "Aluno removido da turma",
        description: "Notas e ocorrências foram preservadas no histórico do aluno.",
      });
      setRemovingStudent(null);
      setRemoveReason("");
      loadClass();
    } finally {
      setActionLoading(false);
    }
  };

  const handleAddAssignment = async () => {
    if (!selectedTeacherId || !selectedSubjectId) return;
    setActionLoading(true);
    try {
      const res = await secureFetch(`/api/classes/${params.id}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId: selectedTeacherId,
          subjectId: selectedSubjectId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast({ tone: "error", title: "Não foi possível vincular", description: json.error });
        return;
      }
      showToast({
        tone: "success",
        title: "Professor e disciplina vinculados",
        description: "Os alunos da turma já podem receber notas nessa disciplina.",
      });
      loadClass();
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteAssignment = async (assignmentId: string) => {
    setActionLoading(true);
    try {
      const res = await secureFetch(`/api/classes/${params.id}/assignments/${assignmentId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showToast({ tone: "success", title: "Vínculo removido com sucesso" });
        loadClass();
      }
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-sm text-ink-muted">Carregando dados da turma...</div>;
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link href="/turmas" className="btn-secondary">
          <ArrowLeft className="h-4 w-4" />
          Voltar para Turmas
        </Link>
        <div className="card-surface p-8 text-center text-sm font-medium text-danger">
          {error ?? "Turma não encontrada."}
        </div>
      </div>
    );
  }

  const { schoolClass, availableStudents, allTeachers, allSubjects } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/turmas" className="btn-secondary">
          <ArrowLeft className="h-4 w-4" />
          Voltar para Turmas
        </Link>
        <div className="flex flex-wrap gap-2">
          <Link href={`/notas?classId=${schoolClass.id}`} className="btn-primary">
            <GraduationCap className="h-4 w-4" />
            Ver notas da turma
          </Link>
          <Link href={`/ocorrencias?classId=${schoolClass.id}`} className="btn-secondary">
            <ClipboardList className="h-4 w-4" />
            Ver ocorrências
          </Link>
        </div>
      </div>

      {/* Cabeçalho da turma */}
      <section className="card-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold text-ink">{schoolClass.name}</h1>
              <StatusBadge
                label={SHIFT_LABELS[schoolClass.shift] ?? schoolClass.shift}
                tone="brand"
              />
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {schoolClass.gradeLevel} • Ano letivo {schoolClass.schoolYear} •{" "}
              {schoolClass.students.length} aluno(s) matriculado(s)
            </p>
          </div>
        </div>

        {/* Professores e disciplinas */}
        <div className="mt-5 border-t border-line pt-5">
          <h2 className="text-sm font-semibold text-ink">Professores e disciplinas</h2>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {schoolClass.assignments.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-semibold text-ink">{a.subjectName}</p>
                  <p className="text-xs text-ink-muted">{a.teacherName}</p>
                </div>
                {isAdmin ? (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleDeleteAssignment(a.id)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-danger hover:bg-danger-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Desvincular
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          {isAdmin && allTeachers.length > 0 && allSubjects.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-end gap-2.5 rounded-lg border border-line bg-subtle p-3.5">
              <div className="min-w-[200px] flex-1">
                <label className="mb-1 block text-xs font-medium text-ink-secondary">
                  Vincular professor
                </label>
                <select
                  value={selectedTeacherId}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="input-field py-2"
                >
                  {allTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.specialty})
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-[180px] flex-1">
                <label className="mb-1 block text-xs font-medium text-ink-secondary">
                  Disciplina
                </label>
                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="input-field py-2"
                >
                  {allSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleAddAssignment}
                className="btn-secondary"
              >
                <Plus className="h-4 w-4" />
                Vincular
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {/* Adicionar aluno (Admin) */}
      {isAdmin && availableStudents.length > 0 ? (
        <section className="card-surface flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[240px] flex-1">
            <label htmlFor="add-student-to-class" className="field-label">
              Adicionar aluno existente nesta turma
            </label>
            <select
              id="add-student-to-class"
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="input-field"
            >
              <option value="">Selecione um aluno...</option>
              {availableStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.registrationNumber})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={!selectedStudentId || actionLoading}
            onClick={handleAddStudent}
            className="btn-primary"
          >
            <UserPlus className="h-4 w-4" />
            Adicionar à turma
          </button>
        </section>
      ) : null}

      {/* Tabela de alunos da turma */}
      <section className="card-surface overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-base font-semibold text-ink">
            Alunos da turma ({schoolClass.students.length})
          </h2>
        </div>

        {schoolClass.students.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink-muted">
            Nenhum aluno matriculado nesta turma no momento.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th className="px-5 py-3.5">Aluno</th>
                  <th className="px-4 py-3.5">Matrícula</th>
                  <th className="px-4 py-3.5">Situação</th>
                  <th className="px-4 py-3.5 text-center">Média geral</th>
                  <th className="px-4 py-3.5 text-center">Ocorrências</th>
                  <th className="px-5 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {schoolClass.students.map((st) => (
                  <tr key={st.id} className="hover:bg-subtle">
                    <td className="px-5 py-3.5 font-medium text-ink">{st.fullName}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-ink-secondary">
                      {st.registrationNumber}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={STUDENT_STATUS_LABELS[st.status] ?? st.status}
                        tone={STUDENT_STATUS_TONES[st.status] ?? "neutral"}
                      />
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      {st.overallAverage !== null ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="font-semibold tabular-nums">
                            {formatGradePtBr(st.overallAverage)}
                          </span>
                          {st.averageStatus ? (
                            <StatusBadge
                              label={GRADE_STATUS_LABELS[st.averageStatus] ?? st.averageStatus}
                              tone={GRADE_STATUS_TONES[st.averageStatus] ?? "neutral"}
                            />
                          ) : null}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center tabular-nums text-ink-secondary">
                      {st.occurrenceCount}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <Link
                          href={`/alunos/${st.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-subtle"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Perfil
                        </Link>
                        <Link
                          href={`/alunos/${st.id}?aba=notas`}
                          className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-subtle"
                        >
                          <GraduationCap className="h-3.5 w-3.5" />
                          Notas
                        </Link>
                        <Link
                          href={`/alunos/${st.id}?aba=ocorrencias`}
                          className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-subtle"
                        >
                          <ClipboardList className="h-3.5 w-3.5" />
                          Ocorrências
                        </Link>
                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => {
                              setRemovingStudent({
                                enrollmentId: st.enrollmentId,
                                fullName: st.fullName,
                              });
                              setRemoveReason("");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1.5 text-xs font-medium text-danger hover:bg-danger-border/40"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                            Remover
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(removingStudent)}
        title={`Remover ${removingStudent?.fullName ?? ""} da turma?`}
        description="O aluno sairá da lista ativa desta turma, mas todo o histórico de notas e ocorrências permanecerá preservado."
        confirmLabel="Remover da turma"
        danger
        loading={actionLoading}
        onConfirm={handleConfirmRemove}
        onCancel={() => setRemovingStudent(null)}
      >
        <div>
          <label htmlFor="remove-reason" className="field-label">
            Motivo da remoção (obrigatório)
          </label>
          <input
            id="remove-reason"
            type="text"
            value={removeReason}
            onChange={(e) => setRemoveReason(e.target.value)}
            placeholder="Ex.: Transferência de turma ou solicitação do responsável"
            className="input-field"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
