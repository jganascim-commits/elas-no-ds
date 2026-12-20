import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_CATALOG } from "../src/lib/constants";

const prisma = new PrismaClient();

const ADMIN_DEFAULT_PASSWORD = process.env.ADMIN_PASSWORD ?? "TDS@2026#JP";

// 37 alunos únicos do 1º TDS (nomes em Title Case e e-mails exatos; duplicatas removidas).
const STUDENTS_1_TDS: Array<{ fullName: string; email: string }> = [
  { fullName: "Allan Gabriel Cordeiro dos Santos", email: "s.allan11@escola.pr.gov.br" },
  { fullName: "Ana Maria Oliveira Orique", email: "ana.orique@escola.pr.gov.br" },
  { fullName: "Antony Benicio Guimaraes", email: "antony.guimaraes@escola.pr.gov.br" },
  { fullName: "Bruno Henrique Oliveira da Silva", email: "oliveira.silva.bruno1602@escola.pr.gov.br" },
  { fullName: "Daiane Mendes", email: "daianemendes469@gmail.com" },
  { fullName: "Felipe Gabriel da Silva Araujo", email: "felipe.araujo24@escola.pr.gov.br" },
  { fullName: "Fernando de Souza Filho", email: "souza.filho.fernando@escola.pr.gov.br" },
  { fullName: "Gabriel da Silva Motta", email: "silva.motta.gabriel@escola.pr.gov.br" },
  { fullName: "Gustavo Pagan de Mendonca", email: "gustavo.pagan.mendonca@escola.pr.gov.br" },
  { fullName: "Joao Alexandre Leite de Jesus", email: "joao.leite.jesus@escola.pr.gov.br" },
  { fullName: "Joao Emanuel Mendes Santana", email: "joao.mendes.santana@escola.pr.gov.br" },
  { fullName: "Joao Paulo Souza Tkacz", email: "joao.tkacz@escola.pr.gov.br" },
  { fullName: "João Pedro de Moraes Guilherme", email: "joao.moraes.guilherme@escola.pr.gov.br" },
  { fullName: "Joao Pedro Ganascim", email: "joao.ganascim@escola.pr.gov.br" },
  { fullName: "Joaquim dos Santos Lindner Vitor", email: "joaquim.lindner.vitor@escola.pr.gov.br" },
  { fullName: "Jose Eduardo dos Santos Filho", email: "f.jose26@escola.pr.gov.br" },
  { fullName: "Kaua Felipe Jamiuk de Oliveira", email: "kaua.jamiuk.oliveira@escola.pr.gov.br" },
  { fullName: "Kauan Dias de Moraes", email: "kauan.dias.moraes@escola.pr.gov.br" },
  { fullName: "Kawam Gabriel Thomaz da Silva Gomes", email: "kawam.gomes@escola.pr.gov.br" },
  { fullName: "Khawan de Oliveira Vilas Boas", email: "khawan.boas@escola.pr.gov.br" },
  { fullName: "Leticia Chlusewicz Parolim", email: "leticia.parolim@escola.pr.gov.br" },
  { fullName: "Luis Eduardo Guimaraes Lisboa", email: "luis.guimaraes.lisboa@escola.pr.gov.br" },
  { fullName: "Miguel Henrique Souza Miranda", email: "miguel.souza.miranda@escola.pr.gov.br" },
  { fullName: "Miguel Mathias dos Santos", email: "miguel.mathias.santos@escola.pr.gov.br" },
  { fullName: "Murilo Augusto Francisquini", email: "murilo.francisquini@escola.pr.gov.br" },
  { fullName: "Nicolas Dias Panasol", email: "nicolas.panasol@escola.pr.gov.br" },
  { fullName: "Nicolas Gabriel da Silva Paulino", email: "paulino.nicolas@escola.pr.gov.br" },
  { fullName: "Pablo Henrique dos Santos Araujo", email: "pablo.araujo11@escola.pr.gov.br" },
  { fullName: "Pablo Lorenzo da Silva Bueno", email: "silva.bueno.pablo@escola.pr.gov.br" },
  { fullName: "Pedro Henrique Firmiano Popowicz", email: "pedro.popowicz@escola.pr.gov.br" },
  { fullName: "Pedro Henrique Vieira Alves", email: "pedro.vieira.alves@escola.pr.gov.br" },
  { fullName: "Robson Miguel Anacleto Costa", email: "robson.anacleto.costa@escola.pr.gov.br" },
  { fullName: "Ruanna Gabrielly Tiski Wzsolek", email: "ruanna.wzsolek@escola.pr.gov.br" },
  { fullName: "Thiemy Thayara Pizani Martins", email: "thiemy.martins@escola.pr.gov.br" },
  { fullName: "Victor Fernando Sembarski Picnosca Camargo", email: "victor.picnosca.camargo@escola.pr.gov.br" },
  { fullName: "Vitoria Oliveira Aguilar", email: "vitoria.aguilar@escola.pr.gov.br" },
  { fullName: "Yuri Rafael Noronha Iancoski Hossaka", email: "yuri.hossaka@escola.pr.gov.br" },
];

async function main() {
  console.log("Iniciando carga do sistema COLÉGIO — Turma 1º TDS...");

  // 1. Limpeza segura para manter o seed idempotente
  await prisma.loginRateLimit.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.occurrenceRevision.deleteMany();
  await prisma.occurrence.deleteMany();
  await prisma.gradeHistory.deleteMany();
  await prisma.grade.deleteMany();
  await prisma.enrollment.deleteMany();
  await prisma.teachingAssignment.deleteMany();
  await prisma.student.deleteMany();
  await prisma.schoolClass.deleteMany();
  await prisma.subject.deleteMany();
  await prisma.teacher.deleteMany();
  await prisma.session.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.schoolSettings.deleteMany();
  await prisma.user.deleteMany();

  // 2. Permissões e papéis
  const permissionRecords = new Map<string, string>();
  for (const perm of PERMISSION_CATALOG) {
    const created = await prisma.permission.create({
      data: {
        code: perm.code,
        name: perm.name,
        description: perm.description,
      },
    });
    permissionRecords.set(perm.code, created.id);
  }

  for (const [role, codes] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    for (const code of codes) {
      const permissionId = permissionRecords.get(code);
      if (!permissionId) continue;
      await prisma.rolePermission.create({
        data: { role, permissionId },
      });
    }
  }

  // 3. Único administrador: JP
  const adminJP = await prisma.user.create({
    data: {
      name: "JP",
      email: "jp@colegio.edu.br",
      passwordHash: hashPassword(ADMIN_DEFAULT_PASSWORD),
      role: "ADMIN",
      avatarInitials: "JP",
      active: true,
    },
  });

  // 4. Configurações da escola
  await prisma.schoolSettings.create({
    data: {
      id: "default",
      schoolName: "COLÉGIO",
      currentSchoolYear: 2026,
      minPassingAverage: 60,
      attentionMinAverage: 50,
      maxTrimesterGrade: 100,
      allowTeacherContactView: false,
      updatedById: adminJP.id,
    },
  });

  // 5. Disciplinas do 1º TDS
  const subjectsSeed = [
    { name: "Lógica de Programação", code: "LOG" },
    { name: "Programação Web", code: "WEB" },
    { name: "Banco de Dados", code: "BD" },
    { name: "Língua Portuguesa", code: "PORT" },
    { name: "Matemática", code: "MAT" },
  ];

  const createdSubjects = [];
  for (const s of subjectsSeed) {
    const subject = await prisma.subject.create({
      data: { name: s.name, code: s.code, active: true },
    });
    createdSubjects.push(subject);
  }

  // 6. Única turma: 1º TDS
  const turma1TDS = await prisma.schoolClass.create({
    data: {
      name: "1º TDS",
      gradeLevel: "1º Ano — Técnico em Desenvolvimento de Sistemas",
      schoolYear: 2026,
      shift: "MANHA",
      active: true,
    },
  });

  // 7. 37 alunos do 1º TDS (sem notas fictícias e sem ocorrências fictícias)
  for (let i = 0; i < STUDENTS_1_TDS.length; i++) {
    const entry = STUDENTS_1_TDS[i];
    const registrationNumber = `2026${String(1001 + i)}`;

    const student = await prisma.student.create({
      data: {
        fullName: entry.fullName,
        registrationNumber,
        email: entry.email,
        birthDate: "2010-01-01",
        guardianName: "Responsável a informar",
        guardianPhone: null,
        guardianEmail: null,
        address: null,
        status: "ATIVO",
        pedagogicalSummary: null,
        isDemo: false,
      },
    });

    await prisma.enrollment.create({
      data: {
        studentId: student.id,
        schoolClassId: turma1TDS.id,
        schoolYear: 2026,
        status: "ATIVA",
        createdById: adminJP.id,
      },
    });

    for (const subject of createdSubjects) {
      await prisma.grade.create({
        data: {
          studentId: student.id,
          schoolClassId: turma1TDS.id,
          subjectId: subject.id,
          schoolYear: 2026,
          trimester1: null,
          trimester2: null,
          trimester3: null,
          finalSum: 0,
          annualAverage: 0,
          updatedById: adminJP.id,
        },
      });
    }
  }

  // 8. Notificação de boas-vindas para JP
  await prisma.notification.create({
    data: {
      userId: adminJP.id,
      title: "Turma 1º TDS pronta",
      message: `Os ${STUDENTS_1_TDS.length} alunos do 1º TDS foram cadastrados com sucesso. Notas e ocorrências estão prontas para lançamento.`,
      severity: "POSITIVE",
      linkUrl: "/turmas",
      read: false,
    },
  });

  console.log(`Seed concluído! Admin: JP | Turma: 1º TDS | Alunos: ${STUDENTS_1_TDS.length}`);
}

main()
  .catch((err) => {
    console.error("Erro ao executar seed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
