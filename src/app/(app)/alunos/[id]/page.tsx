"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  PlusCircle,
  Lock,
  Pencil,
  Phone,
  Mail,
  MapPin,
  User,
  Calendar,
  BookOpen,
  FileDown,
} from "lucide-react";
import {
  STUDENT_STATUS_LABELS,
  STUDENT_STATUS_TONES,
  GRADE_STATUS_LABELS,
  GRADE_STATUS_TONES,
  ENROLLMENT_STATUS_LABELS,
  USER_ROLE_LABELS,
  AUDIT_ENTITY_LABELS,
  OCCURRENCE_TYPE_LABELS,
  OCCURRENCE_STATUS_LABELS,
} from "@/lib/constants";
import {
  calculateAge,
  formatDatePtBr,
  formatDateTimePtBr,
} from "@/lib/formatters";
import { formatGradePtBr, formatPointsPtBr } from "@/lib/grades";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  OccurrenceTimeline,
  type OccurrenceItem,
} from "@/components/occurrences/OccurrenceTimeline";
import {
  OccurrenceModal,
  type EditableOccurrence,
} from "@/components/occurrences/OccurrenceModal";
import { StudentFormModal } from "@/components/students/StudentFormModal";
import { exportInstitutionalPdf } from "@/lib/pdfExport";

type ProfileTab = "resumo" | "ocorrencias" | "notas" | "historico";

interface StudentDetailResponse {
  student: {
    id: string;
    fullName: string;
    registrationNumber: string;
    email?: string | null;
    birthDate: string;
    guardianName: string;
    guardianPhone: string | null;
    guardianEmail: string | null;
    address: string | null;
    contactsRestricted: boolean;
    status: string;
    pedagogicalSummary: string | null;
    isDemo: boolean;
    currentClass: { id: string; name: string; shift: string; schoolYear: number } | null;
    enrollments: Array<{
      id: string;
      status: string;
      schoolYear: number;
      enrolledAt: string;
      endedAt: string | null;
      endReason: string | null;
      schoolClass: { id: string; name: string };
    }>;
  };
  grades: Array<{
    id: string;
    subject: { id: string; name: string; code: string };
    schoolClass: { id: string; name: string };
    trimester1: number | null;
    trimester2: number | null;
    trimester3: number | null;
    finalSum: number;
    annualAverage: number;
    status: string;
    updatedBy: { id: string; name: string } | null;
    updatedAt: string;
    canEdit: boolean;
  }>;
  occurrences: OccurrenceItem[];
  history: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    entityType: string;
    summary: string;
    createdAt: string;
  }>;
  settings: {
    schoolName: string;
    currentSchoolYear: number;
    minPassingAverage: number;
    attentionMinAverage: number;
  };
}

export default function StudentProfilePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get("aba") as ProfileTab) || "resumo";

  const [tab, setTab] = useState<ProfileTab>(
    ["resumo", "ocorrencias", "notas", "historico"].includes(initialTab)
      ? initialTab
      : "resumo"
  );
  const [data, setData] = useState<StudentDetailResponse | null>(null);
  const [currentUser, setCurrentUser] = useState<{ name: string; role: string; permissions: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [occModalOpen, setOccModalOpen] = useState(false);
  const [editingOcc, setEditingOcc] = useState<EditableOccurrence | null>(null);
  const [editStudentOpen, setEditStudentOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, meRes] = await Promise.all([
        fetch(`/api/students/${params.id}`, { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível carregar o perfil do aluno.");
        setData(null);
        return;
      }
      setData(json);
      if (meRes.ok) {
        const meJson = await meRes.json();
        setCurrentUser(meJson.user);
      }
    } catch {
      setError("Falha de conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleExportDossierPdf = () => {
    if (!data) return;
    exportInstitutionalPdf({
      schoolName: data.settings.schoolName,
      title: `Histórico Individual — ${data.student.fullName}`,
      subtitle: `Matrícula: ${data.student.registrationNumber} | Turma: ${data.student.currentClass?.name ?? "Sem turma"}`,
      generatedBy: currentUser?.name ?? "Equipe Escolar",
      summaryItems: [
        { label: "Disciplinas", value: String(data.grades.length) },
        { label: "Registros", value: String(data.occurrences.length) },
        { label: "Meta anual", value: formatGradePtBr(data.settings.minPassingAverage) },
      ],
      columns: ["Disciplina", "1º Trim.", "2º Trim.", "3º Trim.", "Média final", "Média anual", "Situação"],
      rows: data.grades.map((g) => [
        g.subject.name,
        formatPointsPtBr(g.trimester1),
        formatPointsPtBr(g.trimester2),
        formatPointsPtBr(g.trimester3),
        `${formatPointsPtBr(g.finalSum)} pts`,
        formatGradePtBr(g.annualAverage),
        GRADE_STATUS_LABELS[g.status] ?? g.status,
      ]),
      filename: `historico-${data.student.registrationNumber}.pdf`,
      footnote: "Documento gerado pelo sistema COLÉGIO — Registro de Classe Online.",
    });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-40 animate-pulse rounded-lg bg-subtle-hover" />
        <div className="h-44 animate-pulse rounded-xl bg-subtle-hover" />
        <div className="h-72 animate-pulse rounded-xl bg-subtle-hover" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link href="/alunos" className="btn-secondary">
          <ArrowLeft className="h-4 w-4" />
          Voltar para Alunos
        </Link>
        <div className="card-surface p-8 text-center">
          <p className="text-sm font-semibold text-danger">
            {error ?? "Aluno não encontrado."}
          </p>
        </div>
      </div>
    );
  }

  const { student, grades, occurrences, history, settings } = data;
  const age = calculateAge(student.birthDate);
  const canEditStudent =
    currentUser?.role === "ADMIN" || currentUser?.permissions.includes("students.write");
  const canCreateOccurrence =
    currentUser?.role === "ADMIN" ||
    currentUser?.role === "COORDENACAO" ||
    currentUser?.permissions.includes("occurrences.create");

  const tabs: Array<{ id: ProfileTab; label: string; count?: number }> = [
    { id: "resumo", label: "Resumo" },
    { id: "ocorrencias", label: "Anotações e ocorrências", count: occurrences.length },
    { id: "notas", label: "Notas e médias", count: grades.length },
    { id: "historico", label: "Histórico", count: history.length },
  ];

  const avgBelowTargetCount = grades.filter((g) => g.annualAverage < settings.minPassingAverage).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/alunos" className="btn-secondary">
          <ArrowLeft className="h-4 w-4" />
          Voltar para Alunos
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={handleExportDossierPdf} className="btn-secondary">
            <FileDown className="h-4 w-4" />
            Exportar PDF
          </button>
          {canEditStudent ? (
            <button type="button" onClick={() => setEditStudentOpen(true)} className="btn-secondary">
              <Pencil className="h-4 w-4" />
              Editar dados
            </button>
          ) : null}
          {canCreateOccurrence ? (
            <button
              type="button"
              onClick={() => {
                setEditingOcc(null);
                setOccModalOpen(true);
              }}
              className="btn-primary"
            >
              <PlusCircle className="h-4 w-4" />
              + Adicionar registro
            </button>
          ) : null}
        </div>
      </div>

      {/* Cabeçalho e informações pessoais */}
      <section className="card-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-brand-soft font-display text-lg font-bold text-brand ring-1 ring-brand-border">
              {student.fullName
                .split(" ")
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0])
                .join("")
                .toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold text-ink">{student.fullName}</h1>
                <StatusBadge
                  label={STUDENT_STATUS_LABELS[student.status] ?? student.status}
                  tone={STUDENT_STATUS_TONES[student.status] ?? "neutral"}
                />
                {student.isDemo ? (
                  <StatusBadge label="Dados de demonstração" tone="brand" />
                ) : null}
              </div>
              <p className="mt-1 text-sm text-ink-secondary">
                Matrícula <span className="font-mono font-semibold">{student.registrationNumber}</span>
                {" • "}
                {student.currentClass ? (
                  <Link
                    href={`/turmas/${student.currentClass.id}`}
                    className="font-semibold text-brand hover:underline"
                  >
                    {student.currentClass.name}
                  </Link>
                ) : (
                  "Sem turma vinculada"
                )}
              </p>
              {student.email ? (
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                  <Mail className="h-3.5 w-3.5" />
                  {student.email}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <Calendar className="h-3.5 w-3.5" />
              Data de nascimento
            </p>
            <p className="text-sm font-medium text-ink">
              {formatDatePtBr(student.birthDate)}
              {age !== null ? ` (${age} anos)` : ""}
            </p>
          </div>

          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <User className="h-3.5 w-3.5" />
              Responsável
            </p>
            <p className="text-sm font-medium text-ink">{student.guardianName}</p>
          </div>

          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <BookOpen className="h-3.5 w-3.5" />
              Turma atual
            </p>
            <p className="text-sm font-medium text-ink">
              {student.currentClass?.name ?? "Não enturmado"}
            </p>
          </div>
        </div>

        {/* Informações de contato (acesso restrito) */}
        <div className="mt-5 rounded-lg border border-line bg-canvas p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Informações de contato (acesso restrito)
            </p>
            {student.contactsRestricted ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-attention">
                <Lock className="h-3.5 w-3.5" />
                Visível apenas para Administrador e Coordenação
              </span>
            ) : null}
          </div>

          {student.contactsRestricted ? (
            <p className="mt-2 text-sm text-ink-muted">
              Por proteção de dados escolares, telefone, e-mail e endereço do responsável ficam
              ocultos para o perfil Professor. Em caso de necessidade, procure a coordenação.
            </p>
          ) : (
            <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
              <p className="inline-flex items-center gap-2 text-ink">
                <Phone className="h-4 w-4 text-ink-muted" />
                {student.guardianPhone || "Não informado"}
              </p>
              <p className="inline-flex items-center gap-2 text-ink">
                <Mail className="h-4 w-4 text-ink-muted" />
                {student.guardianEmail || "Não informado"}
              </p>
              <p className="inline-flex items-center gap-2 text-ink">
                <MapPin className="h-4 w-4 shrink-0 text-ink-muted" />
                <span className="truncate">{student.address || "Não informado"}</span>
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Abas do perfil */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "bg-blue-700 text-white dark:bg-blue-600"
                  : "bg-surface text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              <span>{item.label}</span>
              {item.count !== undefined ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    active ? "bg-white/20 text-white" : "bg-subtle text-ink-secondary"
                  }`}
                >
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Conteúdo das abas */}
      {tab === "resumo" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="card-surface p-6">
              <h2 className="font-display text-base font-semibold text-ink">Resumo pedagógico</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                {student.pedagogicalSummary ||
                  "Nenhuma observação pedagógica inicial registrada para este aluno."}
              </p>
            </div>

            <div className="card-surface p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-ink">
                  Registros mais recentes
                </h2>
                <button
                  type="button"
                  onClick={() => setTab("ocorrencias")}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  Ver todos os registros
                </button>
              </div>
              {occurrences.length === 0 ? (
                <p className="mt-3 text-sm text-ink-muted">
                  Nenhuma ocorrência ou anotação registrada ainda.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-line">
                  {occurrences.slice(0, 3).map((occ) => (
                    <li key={occ.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          {OCCURRENCE_TYPE_LABELS[occ.type] ?? occ.type}
                        </span>
                        <span className="text-xs text-ink-muted">
                          {formatDatePtBr(occ.occurredAt)} • {occ.author.name}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-ink-secondary">{occ.description}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="space-y-6 lg:col-span-5">
            <div className="card-surface p-6">
              <h2 className="font-display text-base font-semibold text-ink">Situação escolar</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-line bg-canvas p-3.5">
                  <p className="text-xs text-ink-muted">Ocorrências</p>
                  <p className="mt-1 font-display text-2xl font-bold text-ink">
                    {occurrences.length}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-canvas p-3.5">
                  <p className="text-xs text-ink-muted">Disciplinas abaixo da meta</p>
                  <p
                    className={`mt-1 font-display text-2xl font-bold ${
                      avgBelowTargetCount > 0 ? "text-danger" : "text-positive"
                    }`}
                  >
                    {avgBelowTargetCount}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab("notas")}
                className="btn-secondary mt-4 w-full"
              >
                Consultar notas e médias
              </button>
            </div>

            <div className="card-surface p-6">
              <h2 className="font-display text-base font-semibold text-ink">
                Matrículas registradas
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm">
                {student.enrollments.map((e) => (
                  <li
                    key={e.id}
                    className="rounded-lg border border-line bg-canvas px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {e.schoolClass.name} ({e.schoolYear})
                      </span>
                      <StatusBadge
                        label={ENROLLMENT_STATUS_LABELS[e.status] ?? e.status}
                        tone={e.status === "ATIVA" ? "positive" : "neutral"}
                      />
                    </div>
                    {e.endReason ? (
                      <p className="mt-1 text-xs text-ink-muted">Motivo: {e.endReason}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "ocorrencias" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                Quadro de anotações e ocorrências
              </h2>
              <p className="text-xs text-ink-muted">
                Organizado por data. Nenhuma anotação é apagada silenciosamente.
              </p>
            </div>
            {canCreateOccurrence ? (
              <button
                type="button"
                onClick={() => {
                  setEditingOcc(null);
                  setOccModalOpen(true);
                }}
                className="btn-primary"
              >
                <PlusCircle className="h-4 w-4" />
                + Adicionar registro
              </button>
            ) : null}
          </div>

          <OccurrenceTimeline
            occurrences={occurrences}
            onEdit={(occ) => {
              setEditingOcc({
                id: occ.id,
                studentId: student.id,
                studentName: student.fullName,
                type: occ.type,
                occurredAt: occ.occurredAt,
                description: occ.description,
                additionalNotes: occ.additionalNotes,
                status: occ.status,
              });
              setOccModalOpen(true);
            }}
          />
        </div>
      ) : null}

      {tab === "notas" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                Notas e médias — Ano letivo {settings.currentSchoolYear}
              </h2>
              <p className="text-xs text-ink-muted">
                Média final = soma dos 3 trimestres. Média anual = média final ÷ 3 (meta mínima:{" "}
                {formatGradePtBr(settings.minPassingAverage)}).
              </p>
            </div>
            <Link
              href={`/notas?studentId=${student.id}${
                student.currentClass ? `&classId=${student.currentClass.id}` : ""
              }`}
              className="btn-primary"
            >
              Lançar ou editar notas
            </Link>
          </div>

          <div className="card-surface overflow-hidden">
            {grades.length === 0 ? (
              <p className="p-8 text-center text-sm text-ink-muted">
                Nenhuma nota cadastrada para este aluno ainda.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                    <tr>
                      <th className="px-5 py-3.5">Disciplina</th>
                      <th className="px-4 py-3.5 text-center">1º Trimestre</th>
                      <th className="px-4 py-3.5 text-center">2º Trimestre</th>
                      <th className="px-4 py-3.5 text-center">3º Trimestre</th>
                      <th className="px-4 py-3.5 text-center">Média final (soma)</th>
                      <th className="px-4 py-3.5 text-center">Média anual</th>
                      <th className="px-5 py-3.5">Situação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {grades.map((g) => (
                      <tr key={g.id} className="hover:bg-subtle">
                        <td className="px-5 py-3.5 font-medium text-ink">
                          {g.subject.name}
                          <p className="text-[11px] font-normal text-ink-muted">
                            Atualizado por {g.updatedBy?.name ?? "Sistema"} em{" "}
                            {formatDateTimePtBr(g.updatedAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-center tabular-nums">
                          {formatPointsPtBr(g.trimester1)}
                        </td>
                        <td className="px-4 py-3.5 text-center tabular-nums">
                          {formatPointsPtBr(g.trimester2)}
                        </td>
                        <td className="px-4 py-3.5 text-center tabular-nums">
                          {formatPointsPtBr(g.trimester3)}
                        </td>
                        <td className="px-4 py-3.5 text-center font-semibold tabular-nums text-ink">
                          {formatPointsPtBr(g.finalSum)} pontos
                        </td>
                        <td className="px-4 py-3.5 text-center font-bold tabular-nums text-ink">
                          {formatGradePtBr(g.annualAverage)}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge
                            label={GRADE_STATUS_LABELS[g.status] ?? g.status}
                            tone={GRADE_STATUS_TONES[g.status] ?? "neutral"}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {tab === "historico" ? (
        <div className="card-surface overflow-hidden">
          <div className="border-b border-line px-6 py-4">
            <h2 className="font-display text-base font-semibold text-ink">
              Histórico de auditoria do aluno
            </h2>
            <p className="text-xs text-ink-muted">
              Todas as alterações realizadas em notas, ocorrências, matrículas e cadastro ficam
              registradas com data e responsável.
            </p>
          </div>
          {history.length === 0 ? (
            <p className="p-8 text-center text-sm text-ink-muted">
              Nenhuma alteração registrada no histórico deste aluno.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {history.map((item) => (
                <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        label={AUDIT_ENTITY_LABELS[item.entityType] ?? item.entityType}
                        tone="neutral"
                      />
                      <span className="text-xs font-semibold text-ink-secondary">
                        {item.actorName} ({USER_ROLE_LABELS[item.actorRole] ?? item.actorRole})
                      </span>
                    </div>
                    <p className="text-sm text-ink">{item.summary}</p>
                  </div>
                  <span className="text-xs text-ink-muted">
                    {formatDateTimePtBr(item.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <OccurrenceModal
        open={occModalOpen}
        onClose={() => {
          setOccModalOpen(false);
          setEditingOcc(null);
        }}
        onSaved={() => {
          loadProfile();
          setTab("ocorrencias");
        }}
        fixedStudent={{
          id: student.id,
          fullName: student.fullName,
          registrationNumber: student.registrationNumber,
        }}
        editingOccurrence={editingOcc}
      />

      <StudentFormModal
        open={editStudentOpen}
        onClose={() => setEditStudentOpen(false)}
        onSaved={loadProfile}
        classes={[]}
        student={student}
      />
    </div>
  );
}
