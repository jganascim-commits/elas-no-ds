"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  BookOpen,
  GraduationCap,
  CalendarDays,
  PlusCircle,
  UserPlus,
  ClipboardList,
  FileText,
  BarChart3,
  ChevronRight,
  TrendingUp,
} from "lucide-react";
import { SHIFT_LABELS, USER_ROLE_LABELS } from "@/lib/constants";
import { formatGradePtBr } from "@/lib/grades";

interface DashboardData {
  stats: {
    totalStudents: number;
    totalClasses: number;
    occurrencesThisMonth: number;
    studentsPendingFollowUp: number;
    approvalRate: number;
    overallAverage: number;
  };
  subjectAverages: Array<{
    subjectId: string;
    subjectName: string;
    subjectCode: string;
    average: number;
    count: number;
  }>;
  trimesterTrend: Array<{
    label: string;
    average: number;
    highest: number;
  }>;
  studentPerformance: Array<{
    id: string;
    fullName: string;
    registrationNumber: string;
    className: string;
    overallAverage: number;
    status: "APROVADO" | "ATENCAO" | "ABAIXO_MEDIA";
    occurrenceCount: number;
  }>;
  classesSummary: Array<{
    id: string;
    name: string;
    shift: string;
    studentCount: number;
  }>;
  userProfile: {
    name: string;
    email: string;
    role: string;
    avatarInitials: string;
    teacherSpecialty: string | null;
  };
  settings: {
    schoolName: string;
    currentSchoolYear: number;
    minPassingAverage: number;
    attentionMinAverage: number;
    maxTrimesterGrade: number;
  };
  scopeLabel: string;
}

type PerfFilter = "ALL" | "ATTENTION" | "APPROVED";

function formatTodayLabel(): string {
  const formatted = new Date().toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return `Hoje, ${formatted}`;
}

export default function DashboardPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [canCreateStudent, setCanCreateStudent] = useState(false);
  const [perfFilter, setPerfFilter] = useState<PerfFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const [dashRes, meRes] = await Promise.all([
          fetch("/api/dashboard", { cache: "no-store" }),
          fetch("/api/auth/me", { cache: "no-store" }),
        ]);
        if (!dashRes.ok) {
          throw new Error("Não foi possível carregar o painel inicial.");
        }
        const dashJson = await dashRes.json();
        setDashboard(dashJson);

        if (meRes.ok) {
          const meJson = await meRes.json();
          const perms: string[] = meJson.user?.permissions ?? [];
          setCanCreateStudent(meJson.user?.role === "ADMIN" || perms.includes("students.write"));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao carregar dados.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const filteredStudents = useMemo(() => {
    if (!dashboard) return [];
    const list = dashboard.studentPerformance.filter((s) => {
      if (perfFilter === "ATTENTION") return s.status !== "APROVADO";
      if (perfFilter === "APPROVED") return s.status === "APROVADO";
      return true;
    });
    return list.slice(0, 6);
  }, [dashboard, perfFilter]);

  const maxSubjectScale = useMemo(() => {
    const maxGrade = dashboard?.settings.maxTrimesterGrade ?? 100;
    return maxGrade > 0 ? maxGrade : 100;
  }, [dashboard]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-9 w-56 animate-pulse rounded-xl bg-subtle-hover" />
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((k) => (
            <div key={k} className="h-36 animate-pulse rounded-2xl bg-subtle-hover" />
          ))}
        </div>
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="h-96 animate-pulse rounded-2xl bg-subtle-hover xl:col-span-8" />
          <div className="h-96 animate-pulse rounded-2xl bg-subtle-hover xl:col-span-4" />
        </div>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="card-surface p-8 text-center">
        <p className="text-sm font-semibold text-danger">
          {error ?? "Não foi possível exibir o painel."}
        </p>
      </div>
    );
  }

  const { stats, subjectAverages, trimesterTrend, classesSummary, userProfile, settings } =
    dashboard;

  // Dados para o gráfico de área SVG (Evolução nos trimestres)
  const svgW = 360;
  const svgH = 150;
  const padX = 28;
  const padY = 18;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;
  const trendScaleMax = Math.max(
    settings.maxTrimesterGrade,
    ...trimesterTrend.map((t) => Math.max(t.average, t.highest)),
    100
  );

  const avgPoints = trimesterTrend.map((item, idx) => {
    const x =
      trimesterTrend.length > 1
        ? padX + (idx / (trimesterTrend.length - 1)) * plotW
        : svgW / 2;
    const y = padY + plotH - (Math.min(item.average, trendScaleMax) / trendScaleMax) * plotH;
    return { x, y, ...item };
  });

  const highestPoints = trimesterTrend.map((item, idx) => {
    const x =
      trimesterTrend.length > 1
        ? padX + (idx / (trimesterTrend.length - 1)) * plotW
        : svgW / 2;
    const y = padY + plotH - (Math.min(item.highest, trendScaleMax) / trendScaleMax) * plotH;
    return { x, y, ...item };
  });

  const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return "";
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let path = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const midX = (p0.x + p1.x) / 2;
      path += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    return path;
  };

  const avgLinePath = buildSmoothPath(avgPoints);
  const avgAreaPath =
    avgPoints.length > 0
      ? `${avgLinePath} L ${avgPoints[avgPoints.length - 1].x} ${padY + plotH} L ${avgPoints[0].x} ${padY + plotH} Z`
      : "";
  const highestLinePath = buildSmoothPath(highestPoints);
  const highestAreaPath =
    highestPoints.length > 0
      ? `${highestLinePath} L ${highestPoints[highestPoints.length - 1].x} ${padY + plotH} L ${highestPoints[0].x} ${padY + plotH} Z`
      : "";

  const metaY =
    padY + plotH - (Math.min(settings.minPassingAverage, trendScaleMax) / trendScaleMax) * plotH;
  const highestOverall = trimesterTrend.reduce((max, t) => Math.max(max, t.highest), 0);

  const quickActions = [
    canCreateStudent
      ? {
          title: "Cadastrar aluno",
          subtitle: "Incluir novo aluno em uma turma",
          href: "/alunos?novo=1",
          icon: UserPlus,
          tone: "bg-brand-soft text-brand",
        }
      : {
          title: "Consultar alunos",
          subtitle: "Buscar por nome ou matrícula",
          href: "/alunos",
          icon: Users,
          tone: "bg-brand-soft text-brand",
        },
    {
      title: "Registrar ocorrência",
      subtitle: "Por aluno, com histórico",
      href: "/ocorrencias?nova=1",
      icon: ClipboardList,
      tone: "bg-attention-soft text-attention",
    },
    {
      title: "Lançar e ver notas",
      subtitle: "Cálculo automático dos 3 trimestres",
      href: "/notas",
      icon: GraduationCap,
      tone: "bg-positive-soft text-positive",
    },
    {
      title: "Emitir relatórios",
      subtitle: "Exportação em PDF e impressão",
      href: "/relatorios",
      icon: FileText,
      tone: "bg-subtle text-ink-secondary",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-4 animate-fade-up">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Início</h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            {dashboard.scopeLabel} • Ano letivo {settings.currentSchoolYear}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-secondary shadow-card">
            <CalendarDays className="h-4 w-4 text-ink-muted" />
            <span>{formatTodayLabel()}</span>
          </div>

          <Link href="/ocorrencias?nova=1" className="btn-primary rounded-xl">
            <PlusCircle className="h-4 w-4" />
            Adicionar registro
          </Link>
        </div>
      </div>

      {/* Linha 1: 4 cartões de KPI limpos */}
      <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/alunos"
          className="card-surface flex flex-col items-center justify-center p-6 text-center hover:-translate-y-0.5 hover:border-brand-border animate-fade-up"
          style={{ animationDelay: "40ms" }}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Users className="h-5 w-5" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-ink">
            {stats.totalStudents}
          </p>
          <p className="mt-1 text-sm font-medium text-ink-muted">Total de alunos</p>
        </Link>

        <Link
          href="/notas"
          className="card-surface flex flex-col items-center justify-center p-6 text-center hover:-translate-y-0.5 hover:border-brand-border animate-fade-up"
          style={{ animationDelay: "90ms" }}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
            <GraduationCap className="h-5 w-5" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-ink">
            {stats.approvalRate}%
          </p>
          <p className="mt-1 text-sm font-medium text-ink-muted">Aprovados na meta</p>
        </Link>

        <Link
          href="/turmas"
          className="card-surface flex flex-col items-center justify-center p-6 text-center hover:-translate-y-0.5 hover:border-brand-border animate-fade-up"
          style={{ animationDelay: "140ms" }}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-positive-soft text-positive">
            <BookOpen className="h-5 w-5" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-ink">
            {stats.totalClasses}
          </p>
          <p className="mt-1 text-sm font-medium text-ink-muted">Turmas ativas</p>
        </Link>

        <Link
          href="/ocorrencias"
          className="flex flex-col justify-between rounded-2xl border border-brand-border bg-brand-soft p-6 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:brightness-[0.98] animate-fade-up"
          style={{ animationDelay: "190ms" }}
        >
          <div className="flex items-center justify-between">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-blue-600">
              <BarChart3 className="h-5 w-5" />
            </div>
            <span className="rounded-full bg-surface/80 px-2.5 py-1 text-[11px] font-semibold text-brand">
              {stats.occurrencesThisMonth} no mês
            </span>
          </div>
          <div className="mt-4">
            <p className="font-display text-lg font-bold text-ink">Acompanhamento</p>
            <p className="mt-0.5 text-sm font-medium text-ink-secondary">
              {stats.studentsPendingFollowUp === 1
                ? "1 aluno requer atenção"
                : `${stats.studentsPendingFollowUp} alunos requerem atenção`}
            </p>
            <p className="mt-1 text-xs font-semibold text-brand">
              Meta mínima: {formatGradePtBr(settings.minPassingAverage)} pontos
            </p>
          </div>
        </Link>
      </section>

      {/* Grade principal em 12 colunas */}
      <div className="grid items-start gap-5 xl:grid-cols-12">
        {/* Coluna esquerda: Gráficos limpos + Tabela de Desempenho */}
        <div className="space-y-5 xl:col-span-8">
          <div className="grid gap-5 md:grid-cols-2">
            {/* Gráfico 1: Média por disciplina (barras verticais) */}
            <section className="card-surface p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-ink">
                    Média por disciplina
                  </h2>
                  <p className="text-xs text-ink-muted">Ano letivo {settings.currentSchoolYear}</p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1 text-xs font-bold text-white dark:bg-blue-600">
                  Média {formatGradePtBr(stats.overallAverage)}
                </span>
              </div>

              {subjectAverages.length === 0 ? (
                <div className="mt-6 flex h-40 items-center justify-center text-sm text-ink-muted">
                  Nenhuma nota lançada ainda.
                </div>
              ) : (
                <div className="mt-6">
                  <div className="relative flex h-40 items-end justify-around gap-3 border-b border-line pb-1 pt-6">
                    {/* Linha tracejada da meta */}
                    <div
                      className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-brand/40"
                      style={{
                        bottom: `${Math.min(92, Math.max(8, (settings.minPassingAverage / maxSubjectScale) * 100))}%`,
                      }}
                    >
                      <span className="absolute -top-4 right-0 text-[10px] font-semibold text-brand">
                        Meta {formatGradePtBr(settings.minPassingAverage)}
                      </span>
                    </div>

                    {subjectAverages.map((item) => {
                      const heightPct = Math.max(8, Math.min(100, (item.average / maxSubjectScale) * 100));
                      const barColor =
                        item.average >= settings.minPassingAverage
                          ? "from-sky-400 to-cyan-500"
                          : item.average >= settings.attentionMinAverage
                            ? "from-amber-400 to-amber-500"
                            : "from-rose-400 to-red-500";

                      return (
                        <div
                          key={item.subjectId}
                          className="relative z-10 flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                          title={`${item.subjectName}: ${formatGradePtBr(item.average)}`}
                        >
                          <span className="text-[11px] font-bold tabular-nums text-ink-secondary">
                            {formatGradePtBr(item.average)}
                          </span>
                          <div
                            className={`w-full max-w-[34px] rounded-full bg-gradient-to-t ${barColor} transition-all animate-bar-grow`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-2.5 flex justify-around gap-2">
                    {subjectAverages.map((item) => (
                      <span
                        key={item.subjectId}
                        className="flex-1 truncate text-center text-[11px] font-semibold text-ink-muted"
                        title={item.subjectName}
                      >
                        {item.subjectCode}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Gráfico 2: Evolução nos trimestres (área suave) */}
            <section className="card-surface p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-ink">
                    Evolução nos trimestres
                  </h2>
                  <p className="text-xs text-ink-muted">Média geral e maior nota</p>
                </div>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand">
                  <TrendingUp className="h-4 w-4" />
                </span>
              </div>

              <div className="mt-4">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="h-40 w-full overflow-visible"
                  role="img"
                  aria-label="Evolução das médias nos três trimestres"
                >
                  <defs>
                    <linearGradient id="areaHighest" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.02" />
                    </linearGradient>
                    <linearGradient id="areaAverage" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {/* Linha da meta */}
                  <line
                    x1={padX}
                    x2={svgW - padX}
                    y1={metaY}
                    y2={metaY}
                    stroke="currentColor"
                    className="text-line-strong"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />

                  {/* Área e linha maior nota */}
                  {highestAreaPath ? <path d={highestAreaPath} fill="url(#areaHighest)" /> : null}
                  {highestLinePath ? (
                    <path
                      d={highestLinePath}
                      fill="none"
                      stroke="#22D3EE"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  ) : null}

                  {/* Área e linha média geral */}
                  {avgAreaPath ? <path d={avgAreaPath} fill="url(#areaAverage)" /> : null}
                  {avgLinePath ? (
                    <path
                      d={avgLinePath}
                      fill="none"
                      stroke="#1D4ED8"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  ) : null}

                  {/* Pontos */}
                  {avgPoints.map((pt) => (
                    <g key={pt.label}>
                      <circle cx={pt.x} cy={pt.y} r="4.5" fill="#1D4ED8" />
                      <circle cx={pt.x} cy={pt.y} r="2" fill="#FFFFFF" />
                      <text
                        x={pt.x}
                        y={Math.max(12, pt.y - 9)}
                        textAnchor="middle"
                        className="fill-ink text-[10px] font-bold"
                      >
                        {formatGradePtBr(pt.average)}
                      </text>
                      <text
                        x={pt.x}
                        y={svgH - 2}
                        textAnchor="middle"
                        className="fill-ink-muted text-[11px] font-medium"
                      >
                        {pt.label}
                      </text>
                    </g>
                  ))}
                </svg>

                <div className="mt-2 grid grid-cols-2 gap-3 border-t border-line pt-3 text-center">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                      <span className="h-2 w-2 rounded-full bg-blue-700" />
                      Meta mínima
                    </p>
                    <p className="text-sm font-bold text-ink">
                      {formatGradePtBr(settings.minPassingAverage)}
                    </p>
                  </div>
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                      <span className="h-2 w-2 rounded-full bg-cyan-400" />
                      Maior nota
                    </p>
                    <p className="text-sm font-bold text-ink">
                      {formatGradePtBr(highestOverall)}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Tabela limpa: Desempenho dos alunos */}
          <section className="card-surface overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Desempenho dos alunos
                </h2>
                <p className="text-xs text-ink-muted">
                  Acompanhamento rápido da média anual em cada turma
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-full border border-line bg-subtle p-1 text-xs">
                  {(
                    [
                      { id: "ALL", label: "Todos" },
                      { id: "ATTENTION", label: "Em atenção" },
                      { id: "APPROVED", label: "Aprovados" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPerfFilter(opt.id)}
                      className={`rounded-full px-3 py-1 font-semibold transition-colors ${
                        perfFilter === opt.id
                          ? "bg-surface text-ink shadow-sm"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <Link
                  href="/alunos"
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  Ver todos
                </Link>
              </div>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="border-t border-line px-6 py-10 text-center text-sm text-ink-muted">
                Nenhum aluno encontrado para este filtro.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-y border-line bg-canvas/70 text-xs font-semibold text-ink-muted">
                    <tr>
                      <th className="w-12 px-6 py-3">#</th>
                      <th className="px-4 py-3">Aluno</th>
                      <th className="px-4 py-3">Turma</th>
                      <th className="px-4 py-3">Desempenho</th>
                      <th className="px-4 py-3 text-center">Média anual</th>
                      <th className="px-6 py-3 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredStudents.map((student, idx) => {
                      const pct = Math.max(
                        4,
                        Math.min(100, (student.overallAverage / maxSubjectScale) * 100)
                      );
                      const barClass =
                        student.status === "APROVADO"
                          ? "bg-emerald-500"
                          : student.status === "ATENCAO"
                            ? "bg-amber-500"
                            : "bg-red-500";
                      const pillClass =
                        student.status === "APROVADO"
                          ? "border-positive-border bg-positive-soft text-positive"
                          : student.status === "ATENCAO"
                            ? "border-attention-border bg-attention-soft text-attention"
                            : "border-danger-border bg-danger-soft text-danger";

                      return (
                        <tr key={student.id} className="transition-colors hover:bg-subtle/60">
                          <td className="px-6 py-3.5 text-xs font-semibold tabular-nums text-ink-muted">
                            {String(idx + 1).padStart(2, "0")}
                          </td>
                          <td className="px-4 py-3.5 font-semibold text-ink">
                            {student.fullName}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-ink-muted">
                            {student.className}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="h-2 w-full min-w-[100px] max-w-[180px] overflow-hidden rounded-full bg-subtle">
                              <div
                                className={`h-full rounded-full ${barClass} transition-all`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            <span
                              className={`inline-flex items-center justify-center rounded-full border px-3 py-0.5 text-xs font-bold tabular-nums ${pillClass}`}
                            >
                              {formatGradePtBr(student.overallAverage)}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <Link
                              href={`/alunos/${student.id}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                            >
                              Abrir
                              <ChevronRight className="h-3.5 w-3.5" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Coluna direita: Cartão único limpo (Perfil + Acesso rápido + Turmas) */}
        <aside className="card-surface divide-y divide-line xl:col-span-4">
          {/* Perfil conectado */}
          <div className="flex flex-col items-center px-6 py-7 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-sky-400 font-display text-xl font-bold text-white shadow-sm">
              {userProfile.avatarInitials}
            </div>
            <h2 className="mt-3.5 font-display text-base font-bold text-ink">
              {userProfile.name}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-brand">
              {USER_ROLE_LABELS[userProfile.role] ?? userProfile.role}
              {userProfile.teacherSpecialty ? ` • ${userProfile.teacherSpecialty}` : ""}
            </p>
            <p className="mt-1 text-xs text-ink-muted">{userProfile.email}</p>
          </div>

          {/* Acesso rápido */}
          <div className="p-6">
            <h3 className="mb-3 text-sm font-bold text-ink">Acesso rápido</h3>
            <div className="space-y-1.5">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.title}
                    href={action.href}
                    className="flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-subtle"
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${action.tone}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{action.title}</p>
                      <p className="truncate text-[11px] text-ink-muted">{action.subtitle}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Turmas */}
          <div className="p-6">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">Turmas ativas</h3>
              <Link href="/turmas" className="text-xs font-semibold text-brand hover:underline">
                Ver todas
              </Link>
            </div>
            <div className="space-y-2">
              {classesSummary.map((cls) => (
                <Link
                  key={cls.id}
                  href={`/turmas/${cls.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas/70 px-3.5 py-2.5 transition-colors hover:border-brand-border hover:bg-brand-soft/40"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <BookOpen className="h-4 w-4 shrink-0 text-brand" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{cls.name}</p>
                      <p className="text-[11px] text-ink-muted">
                        {SHIFT_LABELS[cls.shift] ?? cls.shift}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-ink-secondary">
                    {cls.studentCount} alunos
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
