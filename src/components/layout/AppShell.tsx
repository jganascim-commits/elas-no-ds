"use client";

import React, { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Users,
  BookOpen,
  ClipboardList,
  GraduationCap,
  FileText,
  Settings,
  Bell,
  LogOut,
  Search,
  Menu,
  X,
  CheckCheck,
} from "lucide-react";
import { USER_ROLE_LABELS } from "@/lib/constants";
import { formatRelativePtBr } from "@/lib/formatters";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { secureFetch, setClientIntegrityKey } from "@/lib/secureFetch";

export interface ShellUser {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "PROFESSOR" | "COORDENACAO";
  avatarInitials: string;
  teacherSpecialty: string | null;
  permissions: string[];
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  severity: string;
  linkUrl: string | null;
  read: boolean;
  createdAt: string;
}

const NAV_ITEMS = [
  { href: "/", label: "Início", icon: Home },
  { href: "/alunos", label: "Alunos", icon: Users },
  { href: "/turmas", label: "Turmas", icon: BookOpen },
  { href: "/ocorrencias", label: "Registro de ocorrências", icon: ClipboardList },
  { href: "/notas", label: "Notas e médias", icon: GraduationCap },
  { href: "/relatorios", label: "Relatórios", icon: FileText },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
];

export function AppShell({
  user,
  schoolName,
  children,
}: {
  user: ShellUser;
  schoolName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState("");
  const notifRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(data.notifications ?? []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch {
      // ignora erro temporário de rede
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [pathname]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    }
    if (notifOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [notifOpen]);

  const markAsRead = async (id?: string) => {
    try {
      const res = await secureFetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { markAllRead: true }),
      });
      if (res.ok) {
        await loadNotifications();
      }
    } catch {
      // noop
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setClientIntegrityKey(null);
    setLogoutConfirmOpen(false);
    router.push("/entrar");
    router.refresh();
  };

  const handleQuickSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = quickSearch.trim();
    if (!query) {
      router.push("/alunos");
      return;
    }
    router.push(`/alunos?search=${encodeURIComponent(query)}`);
    setQuickSearch("");
  };

  const isNavActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="flex min-h-screen w-full bg-canvas">
      {/* Barra lateral fixa à esquerda (desktop) */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center gap-3 px-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-sky-400 text-sm font-bold text-white shadow-sm">
            C
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-bold tracking-tight text-ink">
              {schoolName}
            </p>
            <p className="truncate text-[11px] font-medium text-ink-muted">
              Gestão Escolar
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Menu principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-brand-soft text-brand shadow-sm"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-brand" : "text-ink-muted"}`} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-line px-3 pb-12 pt-3">
          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-danger-soft hover:text-danger"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Sair do sistema</span>
          </button>
        </div>
      </aside>

      {/* Menu lateral móvel */}
      {mobileMenuOpen ? (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 flex w-72 flex-col bg-surface shadow-elevated">
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-sm font-bold text-white dark:bg-blue-600">
                  C
                </div>
                <span className="font-display text-base font-bold text-ink">{schoolName}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-secondary hover:bg-subtle"
              >
                <X className="h-4 w-4" />
                Fechar
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? "bg-brand-soft text-brand"
                        : "text-ink-secondary hover:bg-subtle hover:text-ink"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-line p-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setLogoutConfirmOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-danger hover:bg-danger-soft"
              >
                <LogOut className="h-4 w-4" />
                <span>Sair do sistema</span>
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Área principal ocupando toda a largura útil */}
      <div className="print-shell-main flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Topo fixo */}
        <header className="no-print sticky top-0 z-20 flex h-16 w-full items-center justify-between gap-4 border-b border-line bg-surface px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs font-medium text-ink lg:hidden"
            >
              <Menu className="h-4 w-4" />
              Menu
            </button>
            <div className="hidden items-center gap-2 sm:flex lg:hidden">
              <span className="font-display text-base font-bold text-ink">{schoolName}</span>
            </div>

            <ThemeToggle />

            <form
              onSubmit={handleQuickSearchSubmit}
              className="hidden w-64 items-center gap-2 md:flex xl:w-80"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  placeholder="Buscar aluno ou matrícula..."
                  className="w-full rounded-full border border-line bg-canvas py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
              </div>
            </form>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {/* Notificações */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
              >
                <Bell className="h-4 w-4" />
                <span className="hidden sm:inline">Notificações</span>
                {unreadCount > 0 ? (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                    {unreadCount}
                  </span>
                ) : null}
              </button>

              {notifOpen ? (
                <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-line bg-surface shadow-elevated sm:w-96">
                  <div className="flex items-center justify-between border-b border-line px-4 py-3">
                    <h3 className="text-sm font-semibold text-ink">Notificações</h3>
                    {unreadCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => markAsRead()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Marcar todas como lidas
                      </button>
                    ) : null}
                  </div>
                  <div className="max-h-96 divide-y divide-line overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-5 text-center text-sm text-ink-muted">
                        Você não possui notificações no momento.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-4 text-sm transition-colors ${
                            n.read ? "bg-surface" : "bg-brand-soft/40"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-ink">{n.title}</p>
                            <span className="shrink-0 text-[11px] text-ink-muted">
                              {formatRelativePtBr(n.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                            {n.message}
                          </p>
                          <div className="mt-2 flex items-center gap-3">
                            {n.linkUrl ? (
                              <Link
                                href={n.linkUrl}
                                onClick={() => {
                                  markAsRead(n.id);
                                  setNotifOpen(false);
                                }}
                                className="text-xs font-semibold text-brand hover:underline"
                              >
                                Abrir registro
                              </Link>
                            ) : null}
                            {!n.read ? (
                              <button
                                type="button"
                                onClick={() => markAsRead(n.id)}
                                className="text-xs font-medium text-ink-muted hover:text-ink"
                              >
                                Marcar como lida
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="h-7 w-px bg-line" />

            {/* Usuário conectado */}
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand ring-1 ring-brand-border">
                {user.avatarInitials}
              </div>
              <div className="hidden text-left sm:block">
                <p className="text-sm font-semibold leading-tight text-ink">{user.name}</p>
                <p className="text-xs leading-tight text-ink-muted">
                  {USER_ROLE_LABELS[user.role] ?? user.role}
                  {user.teacherSpecialty ? ` • ${user.teacherSpecialty}` : ""}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Sair do sistema?"
        description="Sua sessão será encerrada com segurança neste computador. Você poderá entrar novamente quando desejar."
        confirmLabel="Sair agora"
        cancelLabel="Continuar conectado"
        danger
        onConfirm={handleLogout}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
}
