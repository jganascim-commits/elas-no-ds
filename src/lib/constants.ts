export const USER_ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  COORDENACAO: "Coordenação",
  PROFESSOR: "Professor",
};

export const SHIFT_LABELS: Record<string, string> = {
  MANHA: "Manhã",
  TARDE: "Tarde",
  NOITE: "Noite",
  INTEGRAL: "Integral",
};

export const STUDENT_STATUS_LABELS: Record<string, string> = {
  ATIVO: "Ativo",
  EM_ACOMPANHAMENTO: "Em acompanhamento",
  TRANSFERIDO: "Transferido",
  INATIVO: "Inativo",
};

export const STUDENT_STATUS_TONES: Record<string, "positive" | "attention" | "danger" | "neutral" | "brand"> = {
  ATIVO: "positive",
  EM_ACOMPANHAMENTO: "attention",
  TRANSFERIDO: "neutral",
  INATIVO: "danger",
};

export const ENROLLMENT_STATUS_LABELS: Record<string, string> = {
  ATIVA: "Ativa",
  REMOVIDA: "Removida da turma",
  TRANSFERIDA: "Transferida",
  CONCLUIDA: "Concluída",
};

export const OCCURRENCE_TYPE_LABELS: Record<string, string> = {
  ANOTACAO_PEDAGOGICA: "Anotação pedagógica",
  ADVERTENCIA_VERBAL: "Advertência verbal",
  ADVERTENCIA_ESCRITA: "Advertência escrita",
  SUSPENSAO: "Suspensão",
  ELOGIO: "Elogio",
  ACOMPANHAMENTO: "Acompanhamento",
  OUTROS: "Outros",
};

export const OCCURRENCE_TYPE_TONES: Record<string, "positive" | "attention" | "danger" | "neutral" | "brand"> = {
  ANOTACAO_PEDAGOGICA: "brand",
  ADVERTENCIA_VERBAL: "attention",
  ADVERTENCIA_ESCRITA: "danger",
  SUSPENSAO: "danger",
  ELOGIO: "positive",
  ACOMPANHAMENTO: "attention",
  OUTROS: "neutral",
};

export const OCCURRENCE_STATUS_LABELS: Record<string, string> = {
  REGISTRADA: "Registrada",
  ABERTA: "Pendente",
  EM_ACOMPANHAMENTO: "Em acompanhamento",
  RESOLVIDA: "Resolvida",
};

export const OCCURRENCE_STATUS_TONES: Record<string, "positive" | "attention" | "danger" | "neutral" | "brand"> = {
  REGISTRADA: "neutral",
  ABERTA: "attention",
  EM_ACOMPANHAMENTO: "attention",
  RESOLVIDA: "positive",
};

export const GRADE_STATUS_LABELS: Record<string, string> = {
  APROVADO: "Aprovado",
  ATENCAO: "Em atenção",
  ABAIXO_MEDIA: "Abaixo da média",
};

export const GRADE_STATUS_TONES: Record<string, "positive" | "attention" | "danger"> = {
  APROVADO: "positive",
  ATENCAO: "attention",
  ABAIXO_MEDIA: "danger",
};

export const OCCURRENCE_TYPES = [
  "ANOTACAO_PEDAGOGICA",
  "ADVERTENCIA_VERBAL",
  "ADVERTENCIA_ESCRITA",
  "SUSPENSAO",
  "ELOGIO",
  "ACOMPANHAMENTO",
  "OUTROS",
] as const;

export const OCCURRENCE_STATUSES = [
  "REGISTRADA",
  "ABERTA",
  "EM_ACOMPANHAMENTO",
  "RESOLVIDA",
] as const;

export const STUDENT_STATUSES = [
  "ATIVO",
  "EM_ACOMPANHAMENTO",
  "TRANSFERIDO",
  "INATIVO",
] as const;

export const USER_ROLES = ["ADMIN", "COORDENACAO", "PROFESSOR"] as const;

export const SHIFTS = ["MANHA", "TARDE", "NOITE", "INTEGRAL"] as const;

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  Student: "Aluno",
  SchoolClass: "Turma",
  Enrollment: "Matrícula",
  Grade: "Nota",
  Occurrence: "Ocorrência",
  User: "Usuário",
  Subject: "Disciplina",
  SchoolSettings: "Configurações",
  RolePermission: "Permissões",
  Backup: "Cópia de segurança",
  Session: "Acesso",
};

export const PERMISSION_CATALOG = [
  {
    code: "dashboard.view",
    name: "Ver painel inicial",
    description: "Acessar indicadores gerais e atividades recentes.",
  },
  {
    code: "students.read",
    name: "Consultar alunos",
    description: "Visualizar lista e perfil dos alunos autorizados.",
  },
  {
    code: "students.write",
    name: "Cadastrar e editar alunos",
    description: "Criar novos cadastros e atualizar dados pessoais dos alunos.",
  },
  {
    code: "students.contacts",
    name: "Ver contatos restritos",
    description: "Acessar telefone, e-mail e endereço dos responsáveis.",
  },
  {
    code: "classes.read",
    name: "Consultar turmas",
    description: "Visualizar turmas, alunos vinculados e professores.",
  },
  {
    code: "classes.manage",
    name: "Gerenciar turmas e matrículas",
    description: "Criar turmas, vincular professores e adicionar ou remover alunos.",
  },
  {
    code: "occurrences.read",
    name: "Consultar ocorrências",
    description: "Visualizar histórico disciplinar e anotações pedagógicas.",
  },
  {
    code: "occurrences.create",
    name: "Registrar ocorrências",
    description: "Adicionar novas anotações, advertências e elogios.",
  },
  {
    code: "occurrences.edit",
    name: "Corrigir ocorrências",
    description: "Realizar edição auditável com justificativa obrigatória.",
  },
  {
    code: "grades.read",
    name: "Consultar notas e médias",
    description: "Visualizar boletins, médias finais e médias anuais.",
  },
  {
    code: "grades.write",
    name: "Lançar e alterar notas",
    description: "Editar notas dos trimestres conforme turmas e disciplinas autorizadas.",
  },
  {
    code: "reports.read",
    name: "Gerar relatórios e exportar PDF",
    description: "Acessar relatórios escolares, impressão e exportação em PDF.",
  },
  {
    code: "settings.manage",
    name: "Configurar sistema",
    description: "Alterar nota mínima, usuários, disciplinas e permissões.",
  },
  {
    code: "backup.manage",
    name: "Gerenciar cópias de segurança",
    description: "Exportar e restaurar dados completos da escola.",
  },
] as const;

export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  ADMIN: PERMISSION_CATALOG.map((p) => p.code),
  COORDENACAO: [
    "dashboard.view",
    "students.read",
    "students.contacts",
    "classes.read",
    "occurrences.read",
    "occurrences.create",
    "occurrences.edit",
    "grades.read",
    "reports.read",
  ],
  PROFESSOR: [
    "dashboard.view",
    "students.read",
    "classes.read",
    "occurrences.read",
    "occurrences.create",
    "occurrences.edit",
    "grades.read",
    "grades.write",
    "reports.read",
  ],
};
