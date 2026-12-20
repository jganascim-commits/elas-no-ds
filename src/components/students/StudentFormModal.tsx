"use client";

import React, { useEffect, useState } from "react";
import { X, Save } from "lucide-react";
import { STUDENT_STATUSES, STUDENT_STATUS_LABELS } from "@/lib/constants";
import { useToast } from "@/components/ui/ToastProvider";
import { secureFetch } from "@/lib/secureFetch";

interface ClassOption {
  id: string;
  name: string;
  schoolYear: number;
}

export interface EditableStudent {
  id: string;
  fullName: string;
  registrationNumber: string;
  email?: string | null;
  birthDate: string;
  guardianName: string;
  guardianPhone: string | null;
  guardianEmail: string | null;
  address: string | null;
  status: string;
  pedagogicalSummary: string | null;
}

export function StudentFormModal({
  open,
  onClose,
  onSaved,
  classes,
  student = null,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  classes: ClassOption[];
  student?: EditableStudent | null;
}) {
  const { showToast } = useToast();
  const isEditing = Boolean(student);

  const [fullName, setFullName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [studentEmail, setStudentEmail] = useState("");
  const [birthDate, setBirthDate] = useState("2013-01-15");
  const [schoolClassId, setSchoolClassId] = useState("");
  const [status, setStatus] = useState("ATIVO");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  const [address, setAddress] = useState("");
  const [pedagogicalSummary, setPedagogicalSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    if (student) {
      setFullName(student.fullName);
      setRegistrationNumber(student.registrationNumber);
      setStudentEmail(student.email ?? "");
      setBirthDate(student.birthDate);
      setStatus(student.status);
      setGuardianName(student.guardianName);
      setGuardianPhone(student.guardianPhone ?? "");
      setGuardianEmail(student.guardianEmail ?? "");
      setAddress(student.address ?? "");
      setPedagogicalSummary(student.pedagogicalSummary ?? "");
      setSchoolClassId("");
    } else {
      setFullName("");
      setRegistrationNumber(`2026${String(Math.floor(1000 + Math.random() * 8999))}`);
      setStudentEmail("");
      setBirthDate("2010-01-01");
      setSchoolClassId(classes[0]?.id ?? "");
      setStatus("ATIVO");
      setGuardianName("");
      setGuardianPhone("");
      setGuardianEmail("");
      setAddress("");
      setPedagogicalSummary("");
    }
  }, [open, student, classes]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSaving(true);
    try {
      const url = isEditing ? `/api/students/${student!.id}` : "/api/students";
      const method = isEditing ? "PATCH" : "POST";
      const payload = isEditing
        ? {
            fullName: fullName.trim(),
            email: studentEmail.trim() || null,
            birthDate,
            status,
            guardianName: guardianName.trim(),
            guardianPhone: guardianPhone.trim() || null,
            guardianEmail: guardianEmail.trim() || null,
            address: address.trim() || null,
            pedagogicalSummary: pedagogicalSummary.trim() || null,
          }
        : {
            fullName: fullName.trim(),
            registrationNumber: registrationNumber.trim(),
            email: studentEmail.trim() || null,
            birthDate,
            status,
            schoolClassId: schoolClassId || null,
            guardianName: guardianName.trim(),
            guardianPhone: guardianPhone.trim() || null,
            guardianEmail: guardianEmail.trim() || null,
            address: address.trim() || null,
            pedagogicalSummary: pedagogicalSummary.trim() || null,
          };

      const res = await secureFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error ?? "Não foi possível salvar os dados do aluno.");
        return;
      }

      showToast({
        tone: "success",
        title: isEditing ? "Cadastro do aluno atualizado" : "Aluno cadastrado com sucesso",
        description: `${fullName.trim()} foi salvo no sistema.`,
      });
      onSaved();
      onClose();
    } catch {
      setErrorMessage("Falha de conexão com o servidor. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface shadow-elevated animate-scale-in">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              {isEditing ? "Editar dados do aluno" : "Adicionar aluno"}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Preencha os dados escolares e as informações do responsável.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-subtle"
          >
            <X className="h-4 w-4" />
            Fechar
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          {errorMessage ? (
            <div className="rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
              {errorMessage}
            </div>
          ) : null}

          <section className="space-y-4">
            <h3 className="border-b border-line pb-2 text-sm font-semibold text-ink">
              Dados escolares
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="st-name" className="field-label">Nome completo</label>
                <input
                  id="st-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="st-reg" className="field-label">Matrícula</label>
                <input
                  id="st-reg"
                  type="text"
                  required
                  disabled={isEditing}
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="st-student-email" className="field-label">E-mail do aluno</label>
                <input
                  id="st-student-email"
                  type="email"
                  value={studentEmail}
                  onChange={(e) => setStudentEmail(e.target.value)}
                  placeholder="aluno@escola.pr.gov.br"
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="st-birth" className="field-label">Data de nascimento</label>
                <input
                  id="st-birth"
                  type="date"
                  required
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="input-field"
                />
              </div>

              {!isEditing ? (
                <div>
                  <label htmlFor="st-class" className="field-label">Turma inicial</label>
                  <select
                    id="st-class"
                    value={schoolClassId}
                    onChange={(e) => setSchoolClassId(e.target.value)}
                    className="input-field"
                  >
                    <option value="">Sem turma por enquanto</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.schoolYear})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div>
                <label htmlFor="st-status" className="field-label">Situação</label>
                <select
                  id="st-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="input-field"
                >
                  {STUDENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {STUDENT_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <h3 className="border-b border-line pb-2 text-sm font-semibold text-ink">
              Responsável e contato (acesso restrito)
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="st-guardian" className="field-label">Nome do responsável</label>
                <input
                  id="st-guardian"
                  type="text"
                  required
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="st-phone" className="field-label">Telefone</label>
                <input
                  id="st-phone"
                  type="text"
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                  placeholder="(41) 99999-9999"
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="st-email" className="field-label">E-mail do responsável</label>
                <input
                  id="st-email"
                  type="email"
                  value={guardianEmail}
                  onChange={(e) => setGuardianEmail(e.target.value)}
                  placeholder="responsavel@exemplo.com"
                  className="input-field"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="st-address" className="field-label">Endereço</label>
                <input
                  id="st-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>
          </section>

          <div>
            <label htmlFor="st-summary" className="field-label">Resumo pedagógico inicial (opcional)</label>
            <textarea
              id="st-summary"
              rows={2}
              value={pedagogicalSummary}
              onChange={(e) => setPedagogicalSummary(e.target.value)}
              className="input-field resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-line pt-4">
            <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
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
  );
}
