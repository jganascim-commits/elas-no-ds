"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileDown, Printer, FileText, Search } from "lucide-react";
import {
  OCCURRENCE_TYPE_LABELS,
  OCCURRENCE_STATUS_LABELS,
  GRADE_STATUS_LABELS,
  GRADE_STATUS_TONES,
  STUDENT_STATUS_LABELS,
} from "@/lib/constants";
import { formatDatePtBr, formatDateTimePtBr } from "@/lib/formatters";
import { formatGradePtBr, formatPointsPtBr } from "@/lib/grades";
import { exportInstitutionalPdf } from "@/lib/pdfExport";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";

type ReportType =
  | "student-occurrences"
  | "class-grades"
  | "below-target"
  | "occurrences-by-period"
  | "student-dossier";

const REPORT_OPTIONS: Array<{ id: ReportType; title: string; description: string }> = [
  {
    id: "student-occurrences",
    title: "Histórico de ocorrências de um aluno",
    description: "Lista cronológica de anotações, advertências e elogios do aluno selecionado.",
  },
  {
    id: "class-grades",
    title: "Relatório de notas de uma turma",
    description: "Notas dos 3 trimestres, soma anual e média aritmética por disciplina.",
  },
  {
    id: "below-target",
    title: "Alunos com médias abaixo da meta",
    description: "Relação de alunos que ainda não alcançaram a média mínima configurada.",
  },
  {
    id: "occurrences-by-period",
    title: "Quantidade de ocorrências por período",
    description: "Resumo quantitativo por tipo de registro e relação detalhada no período.",
  },
  {
    id: "student-dossier",
    title: "Histórico individual do aluno",
    description: "Ficha consolidada com dados escolares, notas, matrículas e ocorrências.",
  },
];

export default function ReportsPage() {
  const { showToast } = useToast();

  const [reportType, setReportType] = useState<ReportType>("class-grades");
  const [students, setStudents] = useState<Array<{ id: string; fullName: string; registrationNumber: string }>>([]);
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string }>>([]);
  const [userName, setUserName] = useState("Equipe Escolar");

  const [studentId, setStudentId] = useState("");
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [loading, setLoading] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [reportData, setReportData] = useState<any | null>(null);

  useEffect(() => {
    async function loadOptions() {
      const [stRes, clsRes, subRes, meRes] = await Promise.all([
        fetch("/api/students", { cache: "no-store" }),
        fetch("/api/classes", { cache: "no-store" }),
        fetch("/api/subjects", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      if (stRes.ok) {
        const j = await stRes.json();
        const list = j.students ?? [];
        setStudents(list);
        if (list.length > 0) setStudentId(list[0].id);
      }
      if (clsRes.ok) {
        const j = await clsRes.json();
        const list = j.classes ?? [];
        setClasses(list);
        if (list.length > 0) setClassId(list[0].id);
      }
      if (subRes.ok) {
        const j = await subRes.json();
        setSubjects(j.subjects ?? []);
      }
      if (meRes.ok) {
        const j = await meRes.json();
        setUserName(j.user?.name ?? "Equipe Escolar");
      }
    }
    loadOptions();
  }, []);

  const generateReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ type: reportType });
      if (studentId && (reportType === "student-occurrences" || reportType === "student-dossier")) {
        params.set("studentId", studentId);
      }
      if (
        classId &&
        (reportType === "class-grades" ||
          reportType === "below-target" ||
          reportType === "occurrences-by-period")
      ) {
        params.set("classId", classId);
      }
      if (subjectId && subjectId !== "ALL") {
        params.set("subjectId", subjectId);
      }
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);

      const res = await fetch(`/api/reports?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        showToast({
          tone: "error",
          title: "Não foi possível gerar o relatório",
          description: json.error ?? "Verifique os filtros selecionados.",
        });
        setReportData(null);
        return;
      }
      setReportData(json);
    } finally {
      setLoading(false);
    }
  }, [reportType, studentId, classId, subjectId, startDate, endDate, showToast]);

  const handleExportPdf = () => {
    if (!reportData) return;
    const schoolName = reportData.settings?.schoolName ?? "COLÉGIO";
    const footnote = "Documento oficial emitido pelo sistema COLÉGIO — Registro de Classe Online.";

    if (reportData.type === "student-occurrences") {
      exportInstitutionalPdf({
        schoolName,
        title: `Histórico de Ocorrências — ${reportData.student.fullName}`,
        subtitle: `Matrícula: ${reportData.student.registrationNumber} | Turma: ${reportData.student.className}`,
        generatedBy: userName,
        summaryItems: [{ label: "Total de registros", value: String(reportData.occurrences.length) }],
        columns: ["Data", "Tipo", "Situação", "Responsável", "Descrição"],
        rows: reportData.occurrences.map((o: { occurredAt: string; type: string; status: string; author: { name: string }; description: string }) => [
          formatDatePtBr(o.occurredAt),
          OCCURRENCE_TYPE_LABELS[o.type] ?? o.type,
          OCCURRENCE_STATUS_LABELS[o.status] ?? o.status,
          o.author.name,
          o.description,
        ]),
        filename: `ocorrencias-${reportData.student.registrationNumber}.pdf`,
        footnote,
      });
      return;
    }

    if (reportData.type === "class-grades") {
      exportInstitutionalPdf({
        schoolName,
        title: `Relatório de Notas — ${reportData.schoolClass.name}`,
        subtitle: `Ano letivo ${reportData.settings.currentSchoolYear} | Meta mínima: ${formatGradePtBr(reportData.settings.minPassingAverage)}`,
        generatedBy: userName,
        summaryItems: [
          { label: "Registros", value: String(reportData.rows.length) },
          { label: "Meta anual", value: formatGradePtBr(reportData.settings.minPassingAverage) },
        ],
        columns: ["Aluno", "Disciplina", "1º Trim.", "2º Trim.", "3º Trim.", "Soma final", "Média anual", "Situação"],
        rows: reportData.rows.map((r: { studentName: string; subjectName: string; trimester1: number | null; trimester2: number | null; trimester3: number | null; finalSum: number; annualAverage: number; status: string }) => [
          r.studentName,
          r.subjectName,
          formatPointsPtBr(r.trimester1),
          formatPointsPtBr(r.trimester2),
          formatPointsPtBr(r.trimester3),
          `${formatPointsPtBr(r.finalSum)} pts`,
          formatGradePtBr(r.annualAverage),
          GRADE_STATUS_LABELS[r.status] ?? r.status,
        ]),
        filename: `notas-${reportData.schoolClass.name.toLowerCase().replace(/\s+/g, "-")}.pdf`,
        footnote,
      });
      return;
    }

    if (reportData.type === "below-target") {
      exportInstitutionalPdf({
        schoolName,
        title: "Alunos com Médias Abaixo da Meta",
        subtitle: `Meta mínima configurada: ${formatGradePtBr(reportData.settings.minPassingAverage)} pontos`,
        generatedBy: userName,
        summaryItems: [
          { label: "Ocorrências abaixo da meta", value: String(reportData.rows.length) },
        ],
        columns: ["Aluno", "Turma", "Disciplina", "Soma final", "Média anual", "Pontos faltantes", "Situação"],
        rows: reportData.rows.map((r: { studentName: string; className: string; subjectName: string; finalSum: number; annualAverage: number; pointsNeededForTarget: number; status: string }) => [
          r.studentName,
          r.className,
          r.subjectName,
          `${formatPointsPtBr(r.finalSum)} pts`,
          formatGradePtBr(r.annualAverage),
          `${formatPointsPtBr(r.pointsNeededForTarget)} pts`,
          GRADE_STATUS_LABELS[r.status] ?? r.status,
        ]),
        filename: "alunos-abaixo-da-meta.pdf",
        footnote,
      });
      return;
    }

    if (reportData.type === "occurrences-by-period") {
      exportInstitutionalPdf({
        schoolName,
        title: "Quantidade de Ocorrências por Período",
        subtitle:
          startDate || endDate
            ? `Período: ${startDate ? formatDatePtBr(startDate) : "Início"} até ${endDate ? formatDatePtBr(endDate) : "Hoje"}`
            : "Todos os períodos registrados",
        generatedBy: userName,
        summaryItems: [
          { label: "Total no período", value: String(reportData.total) },
          ...reportData.summaryByType.slice(0, 3).map((s: { label: string; count: number }) => ({
            label: s.label,
            value: String(s.count),
          })),
        ],
        columns: ["Data", "Aluno", "Turma", "Tipo", "Responsável", "Descrição"],
        rows: reportData.occurrences.map((o: { occurredAt: string; student: { fullName: string }; schoolClass: { name: string }; type: string; author: { name: string }; description: string }) => [
          formatDatePtBr(o.occurredAt),
          o.student.fullName,
          o.schoolClass.name,
          OCCURRENCE_TYPE_LABELS[o.type] ?? o.type,
          o.author.name,
          o.description,
        ]),
        filename: "ocorrencias-por-periodo.pdf",
        footnote,
      });
      return;
    }

    if (reportData.type === "student-dossier") {
      exportInstitutionalPdf({
        schoolName,
        title: `Histórico Individual — ${reportData.student.fullName}`,
        subtitle: `Matrícula: ${reportData.student.registrationNumber} | Turma: ${reportData.student.currentClass} | Situação: ${STUDENT_STATUS_LABELS[reportData.student.status] ?? reportData.student.status}`,
        generatedBy: userName,
        summaryItems: [
          { label: "Disciplinas", value: String(reportData.grades.length) },
          { label: "Ocorrências", value: String(reportData.occurrences.length) },
          { label: "Meta anual", value: formatGradePtBr(reportData.settings.minPassingAverage) },
        ],
        columns: ["Disciplina", "1º Trim.", "2º Trim.", "3º Trim.", "Soma final", "Média anual", "Situação"],
        rows: reportData.grades.map((g: { subjectName: string; trimester1: number | null; trimester2: number | null; trimester3: number | null; finalSum: number; annualAverage: number; status: string }) => [
          g.subjectName,
          formatPointsPtBr(g.trimester1),
          formatPointsPtBr(g.trimester2),
          formatPointsPtBr(g.trimester3),
          `${formatPointsPtBr(g.finalSum)} pts`,
          formatGradePtBr(g.annualAverage),
          GRADE_STATUS_LABELS[g.status] ?? g.status,
        ]),
        filename: `historico-individual-${reportData.student.registrationNumber}.pdf`,
        footnote,
      });
    }
  };

  const needsStudent = reportType === "student-occurrences" || reportType === "student-dossier";
  const needsClass =
    reportType === "class-grades" ||
    reportType === "below-target" ||
    reportType === "occurrences-by-period";
  const needsSubject = reportType === "class-grades" || reportType === "below-target";
  const needsDates =
    reportType === "student-occurrences" || reportType === "occurrences-by-period";

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Relatórios</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Escolha o tipo de relatório, aplique os filtros desejados e exporte em PDF ou imprima.
          </p>
        </div>

        {reportData ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => window.print()} className="btn-secondary">
              <Printer className="h-4 w-4" />
              Imprimir
            </button>
            <button type="button" onClick={handleExportPdf} className="btn-primary">
              <FileDown className="h-4 w-4" />
              Exportar em PDF
            </button>
          </div>
        ) : null}
      </div>

      {/* Seleção do relatório */}
      <div className="no-print grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {REPORT_OPTIONS.map((opt) => {
          const active = reportType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setReportType(opt.id);
                setReportData(null);
              }}
              className={`rounded-xl border p-4 text-left transition-colors ${
                active
                  ? "border-brand bg-brand-soft"
                  : "border-line bg-surface hover:border-brand-border"
              }`}
            >
              <div className="flex items-center gap-2">
                <FileText className={`h-4 w-4 shrink-0 ${active ? "text-brand" : "text-ink-muted"}`} />
                <p className="text-sm font-semibold text-ink">{opt.title}</p>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{opt.description}</p>
            </button>
          );
        })}
      </div>

      {/* Filtros do relatório */}
      <div className="no-print card-surface p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {needsStudent ? (
            <div>
              <label htmlFor="rep-student" className="field-label">Aluno</label>
              <select
                id="rep-student"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="input-field"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.registrationNumber})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {needsClass ? (
            <div>
              <label htmlFor="rep-class" className="field-label">Turma</label>
              <select
                id="rep-class"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="input-field"
              >
                {reportType !== "class-grades" ? (
                  <option value="ALL">Todas as turmas</option>
                ) : null}
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          ) : null}

          {needsSubject ? (
            <div>
              <label htmlFor="rep-subject" className="field-label">Disciplina</label>
              <select
                id="rep-subject"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="input-field"
              >
                <option value="ALL">Todas as disciplinas</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          ) : null}

          {needsDates ? (
            <>
              <div>
                <label htmlFor="rep-start" className="field-label">Data inicial</label>
                <input
                  id="rep-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="rep-end" className="field-label">Data final</label>
                <input
                  id="rep-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="input-field"
                />
              </div>
            </>
          ) : null}
        </div>

        <div className="mt-4 flex justify-end border-t border-line pt-4">
          <button
            type="button"
            disabled={loading}
            onClick={generateReport}
            className="btn-primary"
          >
            <Search className="h-4 w-4" />
            {loading ? "Gerando relatório..." : "Gerar relatório"}
          </button>
        </div>
      </div>

      {/* Área de visualização e impressão */}
      {reportData ? (
        <section className="print-area card-surface overflow-hidden p-6">
          <div className="border-b border-line pb-4">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">
              {reportData.settings?.schoolName ?? "COLÉGIO"} — Registro de Classe Online
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-ink">
              {REPORT_OPTIONS.find((o) => o.id === reportData.type)?.title}
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Emitido por {userName} em {formatDateTimePtBr(new Date())}
            </p>
          </div>

          {reportData.type === "student-occurrences" ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-lg border border-line bg-canvas p-4 text-sm">
                <p className="font-semibold text-ink">{reportData.student.fullName}</p>
                <p className="text-xs text-ink-secondary">
                  Matrícula: {reportData.student.registrationNumber} • Turma:{" "}
                  {reportData.student.className} • Responsável: {reportData.student.guardianName}
                </p>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2.5">Data</th>
                    <th className="px-3 py-2.5">Tipo</th>
                    <th className="px-3 py-2.5">Responsável</th>
                    <th className="px-3 py-2.5">Descrição</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {reportData.occurrences.map((o: { id: string; occurredAt: string; type: string; author: { name: string }; description: string }) => (
                    <tr key={o.id}>
                      <td className="px-3 py-2.5 whitespace-nowrap">{formatDatePtBr(o.occurredAt)}</td>
                      <td className="px-3 py-2.5">{OCCURRENCE_TYPE_LABELS[o.type] ?? o.type}</td>
                      <td className="px-3 py-2.5">{o.author.name}</td>
                      <td className="px-3 py-2.5">{o.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {reportData.type === "class-grades" ? (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2.5">Aluno</th>
                    <th className="px-3 py-2.5">Disciplina</th>
                    <th className="px-3 py-2.5 text-center">1º Trim.</th>
                    <th className="px-3 py-2.5 text-center">2º Trim.</th>
                    <th className="px-3 py-2.5 text-center">3º Trim.</th>
                    <th className="px-3 py-2.5 text-center">Soma final</th>
                    <th className="px-3 py-2.5 text-center">Média anual</th>
                    <th className="px-3 py-2.5">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {reportData.rows.map((r: { id: string; studentName: string; subjectName: string; trimester1: number | null; trimester2: number | null; trimester3: number | null; finalSum: number; annualAverage: number; status: string }) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2.5 font-medium">{r.studentName}</td>
                      <td className="px-3 py-2.5">{r.subjectName}</td>
                      <td className="px-3 py-2.5 text-center tabular-nums">{formatPointsPtBr(r.trimester1)}</td>
                      <td className="px-3 py-2.5 text-center tabular-nums">{formatPointsPtBr(r.trimester2)}</td>
                      <td className="px-3 py-2.5 text-center tabular-nums">{formatPointsPtBr(r.trimester3)}</td>
                      <td className="px-3 py-2.5 text-center font-semibold tabular-nums">{formatPointsPtBr(r.finalSum)} pts</td>
                      <td className="px-3 py-2.5 text-center font-bold tabular-nums">{formatGradePtBr(r.annualAverage)}</td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          label={GRADE_STATUS_LABELS[r.status] ?? r.status}
                          tone={GRADE_STATUS_TONES[r.status] ?? "neutral"}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {reportData.type === "below-target" ? (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2.5">Aluno</th>
                    <th className="px-3 py-2.5">Turma</th>
                    <th className="px-3 py-2.5">Disciplina</th>
                    <th className="px-3 py-2.5 text-center">Soma final</th>
                    <th className="px-3 py-2.5 text-center">Média anual</th>
                    <th className="px-3 py-2.5 text-center">Faltam para meta</th>
                    <th className="px-3 py-2.5">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {reportData.rows.map((r: { id: string; studentName: string; className: string; subjectName: string; finalSum: number; annualAverage: number; pointsNeededForTarget: number; status: string }) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2.5 font-medium">{r.studentName}</td>
                      <td className="px-3 py-2.5">{r.className}</td>
                      <td className="px-3 py-2.5">{r.subjectName}</td>
                      <td className="px-3 py-2.5 text-center tabular-nums">{formatPointsPtBr(r.finalSum)} pts</td>
                      <td className="px-3 py-2.5 text-center font-bold tabular-nums">{formatGradePtBr(r.annualAverage)}</td>
                      <td className="px-3 py-2.5 text-center font-semibold text-danger tabular-nums">
                        {formatPointsPtBr(r.pointsNeededForTarget)} pts
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          label={GRADE_STATUS_LABELS[r.status] ?? r.status}
                          tone={GRADE_STATUS_TONES[r.status] ?? "neutral"}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {reportData.type === "occurrences-by-period" ? (
            <div className="mt-5 space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-line bg-canvas p-4">
                  <p className="text-xs text-ink-muted">Total de ocorrências</p>
                  <p className="mt-1 font-display text-2xl font-bold text-ink">{reportData.total}</p>
                </div>
                {reportData.summaryByType.map((item: { type: string; label: string; count: number }) => (
                  <div key={item.type} className="rounded-lg border border-line bg-canvas p-4">
                    <p className="text-xs text-ink-muted">{item.label}</p>
                    <p className="mt-1 font-display text-2xl font-bold text-ink">{item.count}</p>
                  </div>
                ))}
              </div>
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2.5">Data</th>
                    <th className="px-3 py-2.5">Aluno</th>
                    <th className="px-3 py-2.5">Turma</th>
                    <th className="px-3 py-2.5">Tipo</th>
                    <th className="px-3 py-2.5">Descrição</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {reportData.occurrences.map((o: { id: string; occurredAt: string; student: { fullName: string }; schoolClass: { name: string }; type: string; description: string }) => (
                    <tr key={o.id}>
                      <td className="px-3 py-2.5 whitespace-nowrap">{formatDatePtBr(o.occurredAt)}</td>
                      <td className="px-3 py-2.5 font-medium">{o.student.fullName}</td>
                      <td className="px-3 py-2.5">{o.schoolClass.name}</td>
                      <td className="px-3 py-2.5">{OCCURRENCE_TYPE_LABELS[o.type] ?? o.type}</td>
                      <td className="px-3 py-2.5">{o.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {reportData.type === "student-dossier" ? (
            <div className="mt-5 space-y-6">
              <div className="grid gap-3 rounded-lg border border-line bg-canvas p-4 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-xs text-ink-muted">Aluno</p>
                  <p className="font-semibold text-ink">{reportData.student.fullName}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">Matrícula / Turma</p>
                  <p className="font-semibold text-ink">
                    {reportData.student.registrationNumber} — {reportData.student.currentClass}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">Responsável</p>
                  <p className="font-semibold text-ink">{reportData.student.guardianName}</p>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold text-ink">Notas escolares</h3>
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2">Disciplina</th>
                      <th className="px-3 py-2 text-center">1º Trim.</th>
                      <th className="px-3 py-2 text-center">2º Trim.</th>
                      <th className="px-3 py-2 text-center">3º Trim.</th>
                      <th className="px-3 py-2 text-center">Média final</th>
                      <th className="px-3 py-2 text-center">Média anual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {reportData.grades.map((g: { subjectName: string; trimester1: number | null; trimester2: number | null; trimester3: number | null; finalSum: number; annualAverage: number }) => (
                      <tr key={g.subjectName}>
                        <td className="px-3 py-2 font-medium">{g.subjectName}</td>
                        <td className="px-3 py-2 text-center tabular-nums">{formatPointsPtBr(g.trimester1)}</td>
                        <td className="px-3 py-2 text-center tabular-nums">{formatPointsPtBr(g.trimester2)}</td>
                        <td className="px-3 py-2 text-center tabular-nums">{formatPointsPtBr(g.trimester3)}</td>
                        <td className="px-3 py-2 text-center tabular-nums">{formatPointsPtBr(g.finalSum)} pts</td>
                        <td className="px-3 py-2 text-center font-bold tabular-nums">{formatGradePtBr(g.annualAverage)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold text-ink">
                  Ocorrências e anotações ({reportData.occurrences.length})
                </h3>
                {reportData.occurrences.length === 0 ? (
                  <p className="text-xs text-ink-muted">Nenhum registro encontrado.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {reportData.occurrences.map((o: { id: string; occurredAt: string; type: string; author: { name: string }; description: string }) => (
                      <li key={o.id} className="rounded-lg border border-line px-3.5 py-2.5">
                        <p className="text-xs font-semibold text-ink">
                          {formatDatePtBr(o.occurredAt)} — {OCCURRENCE_TYPE_LABELS[o.type] ?? o.type} ({o.author.name})
                        </p>
                        <p className="mt-0.5 text-ink-secondary">{o.description}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </section>
      ) : (
        <div className="no-print card-surface p-10 text-center">
          <p className="text-sm font-medium text-ink-secondary">
            Clique em &quot;Gerar relatório&quot; para visualizar os dados antes de imprimir ou
            exportar em PDF.
          </p>
        </div>
      )}
    </div>
  );
}
