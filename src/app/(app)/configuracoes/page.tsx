"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Save, Download, Upload, Shield, Users, BookOpen, Sliders, UserPlus } from "lucide-react";
import { USER_ROLE_LABELS, USER_ROLES } from "@/lib/constants";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { secureFetch } from "@/lib/secureFetch";

type SettingsTab = "criterios" | "usuarios" | "disciplinas" | "permissoes" | "backup" | "conta";

interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  teacherProfile?: {
    specialty: string;
    phone: string | null;
    assignments: Array<{
      schoolClass: { name: string };
      subject: { name: string };
    }>;
  } | null;
}

interface SubjectRecord {
  id: string;
  name: string;
  code: string;
  active: boolean;
}

interface PermissionRecord {
  id: string;
  code: string;
  name: string;
  description: string;
}

export default function SettingsPage() {
  const { showToast } = useToast();
  const [me, setMe] = useState<{
    id: string;
    name: string;
    email: string;
    role: string;
    teacherSpecialty: string | null;
    permissions: string[];
  } | null>(null);
  const [tab, setTab] = useState<SettingsTab>("conta");
  const [loading, setLoading] = useState(true);

  // Critérios de aprovação
  const [schoolName, setSchoolName] = useState("COLÉGIO");
  const [currentSchoolYear, setCurrentSchoolYear] = useState("2026");
  const [minPassingAverage, setMinPassingAverage] = useState("60");
  const [attentionMinAverage, setAttentionMinAverage] = useState("50");
  const [maxTrimesterGrade, setMaxTrimesterGrade] = useState("100");
  const [allowTeacherContactView, setAllowTeacherContactView] = useState(false);

  // Usuários
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState("PROFESSOR");
  const [newUserSpecialty, setNewUserSpecialty] = useState("");

  // Disciplinas
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [newSubjectName, setNewSubjectName] = useState("");
  const [newSubjectCode, setNewSubjectCode] = useState("");

  // Permissões
  const [permissions, setPermissions] = useState<PermissionRecord[]>([]);
  const [matrix, setMatrix] = useState<Record<string, string[]>>({
    ADMIN: [],
    COORDENACAO: [],
    PROFESSOR: [],
  });

  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await fetch("/api/auth/me", { cache: "no-store" });
      if (!meRes.ok) return;
      const meJson = await meRes.json();
      setMe(meJson.user);
      const isAdmin = meJson.user?.role === "ADMIN";
      setTab(isAdmin ? "criterios" : "conta");

      const settingsRes = await fetch("/api/settings", { cache: "no-store" });
      if (settingsRes.ok) {
        const s = (await settingsRes.json()).settings;
        setSchoolName(s.schoolName);
        setCurrentSchoolYear(String(s.currentSchoolYear));
        setMinPassingAverage(String(s.minPassingAverage));
        setAttentionMinAverage(String(s.attentionMinAverage));
        setMaxTrimesterGrade(String(s.maxTrimesterGrade));
        setAllowTeacherContactView(Boolean(s.allowTeacherContactView));
      }

      if (isAdmin) {
        const [uRes, subRes, permRes] = await Promise.all([
          fetch("/api/users", { cache: "no-store" }),
          fetch("/api/subjects", { cache: "no-store" }),
          fetch("/api/permissions", { cache: "no-store" }),
        ]);
        if (uRes.ok) setUsers((await uRes.json()).users ?? []);
        if (subRes.ok) setSubjects((await subRes.json()).subjects ?? []);
        if (permRes.ok) {
          const pj = await permRes.json();
          setPermissions(pj.permissions ?? []);
          setMatrix(pj.matrix ?? { ADMIN: [], COORDENACAO: [], PROFESSOR: [] });
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const isAdmin = me?.role === "ADMIN";

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await secureFetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName,
          currentSchoolYear: Number(currentSchoolYear),
          minPassingAverage: Number(minPassingAverage.replace(",", ".")),
          attentionMinAverage: Number(attentionMinAverage.replace(",", ".")),
          maxTrimesterGrade: Number(maxTrimesterGrade.replace(",", ".")),
          allowTeacherContactView,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast({ tone: "error", title: "Erro ao salvar", description: json.error });
        return;
      }
      showToast({
        tone: "success",
        title: "Critérios de aprovação salvos",
        description: "Os indicadores de notas já estão usando os novos limites.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await secureFetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newUserName,
          email: newUserEmail,
          password: newUserPassword,
          role: newUserRole,
          specialty: newUserSpecialty,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast({ tone: "error", title: "Não foi possível cadastrar", description: json.error });
        return;
      }
      showToast({ tone: "success", title: "Usuário cadastrado com sucesso" });
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      setNewUserSpecialty("");
      const uRes = await fetch("/api/users", { cache: "no-store" });
      if (uRes.ok) setUsers((await uRes.json()).users ?? []);
    } finally {
      setSaving(false);
    }
  };

  const toggleUserActive = async (user: UserRecord) => {
    const res = await secureFetch(`/api/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !user.active }),
    });
    if (res.ok) {
      showToast({
        tone: "success",
        title: user.active ? "Acesso desativado" : "Acesso reativado",
      });
      const uRes = await fetch("/api/users", { cache: "no-store" });
      if (uRes.ok) setUsers((await uRes.json()).users ?? []);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await secureFetch("/api/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newSubjectName, code: newSubjectCode }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast({ tone: "error", title: "Erro ao criar disciplina", description: json.error });
        return;
      }
      showToast({ tone: "success", title: "Disciplina cadastrada com sucesso" });
      setNewSubjectName("");
      setNewSubjectCode("");
      const subRes = await fetch("/api/subjects", { cache: "no-store" });
      if (subRes.ok) setSubjects((await subRes.json()).subjects ?? []);
    } finally {
      setSaving(false);
    }
  };

  const toggleRolePermission = (role: "COORDENACAO" | "PROFESSOR", code: string) => {
    setMatrix((prev) => {
      const current = new Set(prev[role] ?? []);
      if (current.has(code)) current.delete(code);
      else current.add(code);
      return { ...prev, [role]: Array.from(current) };
    });
  };

  const saveRolePermissions = async (role: "COORDENACAO" | "PROFESSOR") => {
    setSaving(true);
    try {
      const res = await secureFetch("/api/permissions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          permissionCodes: matrix[role] ?? [],
        }),
      });
      if (res.ok) {
        showToast({
          tone: "success",
          title: `Permissões de ${USER_ROLE_LABELS[role]} salvas`,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await secureFetch("/api/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast({ tone: "error", title: "Falha ao restaurar backup", description: json.error });
        return;
      }
      showToast({
        tone: "success",
        title: "Cópia de segurança restaurada",
        description: "Os dados foram recuperados com sucesso.",
      });
    } catch {
      showToast({
        tone: "error",
        title: "Arquivo inválido",
        description: "Selecione um arquivo JSON exportado pelo próprio sistema COLÉGIO.",
      });
    } finally {
      e.target.value = "";
    }
  };

  if (loading) {
    return <div className="p-8 text-sm text-ink-muted">Carregando configurações...</div>;
  }

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }> = [
    { id: "criterios", label: "Critérios de aprovação", icon: Sliders, adminOnly: true },
    { id: "usuarios", label: "Usuários e professores", icon: Users, adminOnly: true },
    { id: "disciplinas", label: "Disciplinas", icon: BookOpen, adminOnly: true },
    { id: "permissoes", label: "Permissões", icon: Shield, adminOnly: true },
    { id: "backup", label: "Backup e recuperação", icon: Download, adminOnly: true },
    { id: "conta", label: "Minha conta", icon: Users, adminOnly: false },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || isAdmin);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Configurações</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {isAdmin
            ? "Gerencie critérios de aprovação, equipe escolar, disciplinas, permissões e cópias de segurança."
            : "Consulte os dados da sua conta e os critérios de avaliação vigentes da escola."}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {visibleTabs.map((item) => {
          const Icon = item.icon;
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
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "criterios" && isAdmin ? (
        <form onSubmit={handleSaveSettings} className="card-surface max-w-2xl space-y-5 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="cfg-name" className="field-label">Nome da instituição</label>
              <input
                id="cfg-name"
                type="text"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                required
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="cfg-year" className="field-label">Ano letivo vigente</label>
              <input
                id="cfg-year"
                type="number"
                value={currentSchoolYear}
                onChange={(e) => setCurrentSchoolYear(e.target.value)}
                required
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="cfg-max" className="field-label">Nota máxima por trimestre</label>
              <input
                id="cfg-max"
                type="number"
                value={maxTrimesterGrade}
                onChange={(e) => setMaxTrimesterGrade(e.target.value)}
                required
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="cfg-min" className="field-label">
                Nota mínima para aprovação (Verde)
              </label>
              <input
                id="cfg-min"
                type="number"
                step="0.01"
                value={minPassingAverage}
                onChange={(e) => setMinPassingAverage(e.target.value)}
                required
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="cfg-att" className="field-label">
                Faixa de atenção a partir de (Amarelo)
              </label>
              <input
                id="cfg-att"
                type="number"
                step="0.01"
                value={attentionMinAverage}
                onChange={(e) => setAttentionMinAverage(e.target.value)}
                required
                className="input-field"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-lg border border-line bg-canvas p-4 text-sm">
            <input
              type="checkbox"
              checked={allowTeacherContactView}
              onChange={(e) => setAllowTeacherContactView(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-line-strong text-brand"
            />
            <span>
              <strong className="block text-ink">
                Permitir que professores visualizem contatos dos responsáveis
              </strong>
              <span className="text-xs text-ink-muted">
                Por padrão, telefone, e-mail e endereço dos responsáveis ficam restritos a
                Administrador e Coordenação.
              </span>
            </span>
          </label>

          <div className="flex justify-end border-t border-line pt-4">
            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="h-4 w-4" />
              {saving ? "Salvando..." : "Salvar critérios"}
            </button>
          </div>
        </form>
      ) : null}

      {tab === "usuarios" && isAdmin ? (
        <div className="space-y-6">
          <form onSubmit={handleCreateUser} className="card-surface space-y-4 p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
              <UserPlus className="h-4 w-4 text-brand" />
              Cadastrar professor ou membro da equipe
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="text"
                required
                placeholder="Nome completo"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                className="input-field"
              />
              <input
                type="email"
                required
                placeholder="E-mail institucional"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                className="input-field"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Senha inicial"
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
                className="input-field"
              />
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value)}
                className="input-field"
              >
                {USER_ROLES.map((r) => (
                  <option key={r} value={r}>{USER_ROLE_LABELS[r]}</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Área / disciplina"
                value={newUserSpecialty}
                onChange={(e) => setNewUserSpecialty(e.target.value)}
                className="input-field"
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="btn-primary">
                <Save className="h-4 w-4" />
                Cadastrar usuário
              </button>
            </div>
          </form>

          <div className="card-surface overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase text-ink-secondary">
                <tr>
                  <th className="px-5 py-3.5">Nome</th>
                  <th className="px-4 py-3.5">E-mail</th>
                  <th className="px-4 py-3.5">Perfil</th>
                  <th className="px-4 py-3.5">Situação</th>
                  <th className="px-5 py-3.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-3.5 font-medium text-ink">
                      {u.name}
                      {u.teacherProfile ? (
                        <p className="text-xs text-ink-muted">{u.teacherProfile.specialty}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 text-ink-secondary">{u.email}</td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={USER_ROLE_LABELS[u.role] ?? u.role}
                        tone={u.role === "ADMIN" ? "brand" : u.role === "COORDENACAO" ? "attention" : "neutral"}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={u.active ? "Ativo" : "Desativado"}
                        tone={u.active ? "positive" : "danger"}
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {u.id !== me?.id ? (
                        <button
                          type="button"
                          onClick={() => toggleUserActive(u)}
                          className="btn-secondary py-1.5 text-xs"
                        >
                          {u.active ? "Desativar acesso" : "Reativar acesso"}
                        </button>
                      ) : (
                        <span className="text-xs text-ink-muted">Sua conta</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === "disciplinas" && isAdmin ? (
        <div className="space-y-6">
          <form onSubmit={handleCreateSubject} className="card-surface flex flex-wrap items-end gap-3 p-5">
            <div className="min-w-[220px] flex-1">
              <label htmlFor="sub-name" className="field-label">Nome da disciplina</label>
              <input
                id="sub-name"
                type="text"
                required
                placeholder="Ex.: Geografia"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                className="input-field"
              />
            </div>
            <div className="w-40">
              <label htmlFor="sub-code" className="field-label">Sigla</label>
              <input
                id="sub-code"
                type="text"
                required
                placeholder="Ex.: GEO"
                value={newSubjectCode}
                onChange={(e) => setNewSubjectCode(e.target.value)}
                className="input-field uppercase"
              />
            </div>
            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="h-4 w-4" />
              Adicionar disciplina
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {subjects.map((sub) => (
              <div key={sub.id} className="card-surface flex items-center justify-between p-4">
                <div>
                  <p className="font-semibold text-ink">{sub.name}</p>
                  <p className="font-mono text-xs text-ink-muted">Sigla: {sub.code}</p>
                </div>
                <StatusBadge label={sub.active ? "Ativa" : "Inativa"} tone={sub.active ? "positive" : "neutral"} />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === "permissoes" && isAdmin ? (
        <div className="card-surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-ink">
                Permissões por perfil de acesso
              </h2>
              <p className="text-xs text-ink-muted">
                As permissões são verificadas no servidor em todas as operações.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => saveRolePermissions("COORDENACAO")}
                className="btn-secondary text-xs"
              >
                Salvar Coordenação
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveRolePermissions("PROFESSOR")}
                className="btn-primary text-xs"
              >
                Salvar Professor
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs font-semibold uppercase text-ink-secondary">
                <tr>
                  <th className="px-5 py-3">Permissão</th>
                  <th className="px-4 py-3 text-center">Administrador</th>
                  <th className="px-4 py-3 text-center">Coordenação</th>
                  <th className="px-4 py-3 text-center">Professor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {permissions.map((perm) => (
                  <tr key={perm.code}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-ink">{perm.name}</p>
                      <p className="text-xs text-ink-muted">{perm.description}</p>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input type="checkbox" checked disabled className="h-4 w-4" />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={(matrix.COORDENACAO ?? []).includes(perm.code)}
                        onChange={() => toggleRolePermission("COORDENACAO", perm.code)}
                        className="h-4 w-4 rounded border-line-strong text-brand"
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={(matrix.PROFESSOR ?? []).includes(perm.code)}
                        onChange={() => toggleRolePermission("PROFESSOR", perm.code)}
                        className="h-4 w-4 rounded border-line-strong text-brand"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === "backup" && isAdmin ? (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="card-surface p-6">
            <h2 className="font-display text-base font-semibold text-ink">
              Exportar cópia de segurança
            </h2>
            <p className="mt-2 text-sm text-ink-secondary">
              Baixe um arquivo JSON completo com alunos, turmas, matrículas, notas, ocorrências,
              revisões e histórico de auditoria, protegido com verificação de integridade.
            </p>
            <a href="/api/backup/export" className="btn-primary mt-5">
              <Download className="h-4 w-4" />
              Baixar backup agora
            </a>
          </div>

          <div className="card-surface p-6">
            <h2 className="font-display text-base font-semibold text-ink">
              Restaurar cópia de segurança
            </h2>
            <p className="mt-2 text-sm text-ink-secondary">
              Selecione um arquivo de backup previamente exportado pelo sistema COLÉGIO para
              recuperar todos os dados escolares.
            </p>
            <label className="btn-secondary mt-5 cursor-pointer">
              <Upload className="h-4 w-4" />
              Selecionar arquivo JSON
              <input
                type="file"
                accept="application/json"
                onChange={handleRestoreBackup}
                className="sr-only"
              />
            </label>
          </div>
        </div>
      ) : null}

      {tab === "conta" && me ? (
        <div className="card-surface max-w-xl space-y-4 p-6">
          <h2 className="font-display text-base font-semibold text-ink">Informações da sua conta</h2>
          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-ink-muted">Nome</p>
              <p className="font-semibold text-ink">{me.name}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">E-mail</p>
              <p className="font-semibold text-ink">{me.email}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Função</p>
              <p className="font-semibold text-ink">{USER_ROLE_LABELS[me.role] ?? me.role}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Critério de aprovação atual</p>
              <p className="font-semibold text-ink">
                Média anual ≥ {minPassingAverage} pontos (atenção a partir de {attentionMinAverage})
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
