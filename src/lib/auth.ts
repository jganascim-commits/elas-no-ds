import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { DEFAULT_ROLE_PERMISSIONS } from "./constants";
import type { SettingsPayload } from "./settings";
import {
  deriveSessionIntegrityKey,
  IntegrityError,
  signSessionToken,
  verifySignedSessionToken,
} from "./security";

export const SESSION_COOKIE_NAME = "colegio_session";
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 dias

export interface AuthTeachingAssignment {
  id: string;
  schoolClassId: string;
  subjectId: string;
  schoolClassName: string;
  subjectName: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "PROFESSOR" | "COORDENACAO";
  avatarInitials: string;
  active: boolean;
  teacherId: string | null;
  teacherSpecialty: string | null;
  assignedClassIds: string[];
  teachingAssignments: AuthTeachingAssignment[];
  permissions: string[];
  sessionJti: string;
  integrityKey: string;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function createSignedSession(
  userId: string,
  role: "ADMIN" | "PROFESSOR" | "COORDENACAO"
): { rawToken: string; expiresAt: Date; jti: string } {
  const { token, expiresAt, jti } = signSessionToken(userId, role, SESSION_DURATION_MS);
  return { rawToken: token, expiresAt, jti };
}

export function attachSessionCookie(
  response: NextResponse,
  rawToken: string,
  expiresAt: Date
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    expires: expiresAt,
    secure: process.env.VERCEL === "1",
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}

export async function revokeCurrentSession(): Promise<void> {
  await clearSessionCookie();
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const claims = verifySignedSessionToken(rawToken);
  if (!claims) return null;

  const dbUser = await prisma.user.findUnique({
    where: { id: claims.uid },
    include: {
      teacherProfile: {
        include: {
          assignments: {
            include: {
              schoolClass: { select: { id: true, name: true, active: true } },
              subject: { select: { id: true, name: true, active: true } },
            },
          },
        },
      },
    },
  });

  if (!dbUser || !dbUser.active) {
    return null;
  }

  const role = dbUser.role as "ADMIN" | "PROFESSOR" | "COORDENACAO";
  const rolePermissions = await prisma.rolePermission.findMany({
    where: { role },
    include: { permission: { select: { code: true } } },
  });

  const permissions =
    rolePermissions.length > 0
      ? rolePermissions.map((rp) => rp.permission.code)
      : DEFAULT_ROLE_PERMISSIONS[role] ?? [];

  const assignments: AuthTeachingAssignment[] =
    dbUser.teacherProfile?.assignments
      .filter((a) => a.schoolClass.active && a.subject.active)
      .map((a) => ({
        id: a.id,
        schoolClassId: a.schoolClassId,
        subjectId: a.subjectId,
        schoolClassName: a.schoolClass.name,
        subjectName: a.subject.name,
      })) ?? [];

  const assignedClassIds = Array.from(new Set(assignments.map((a) => a.schoolClassId)));

  return {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    role,
    avatarInitials: dbUser.avatarInitials,
    active: dbUser.active,
    teacherId: dbUser.teacherProfile?.id ?? null,
    teacherSpecialty: dbUser.teacherProfile?.specialty ?? null,
    assignedClassIds,
    teachingAssignments: assignments,
    permissions,
    sessionJti: claims.jti,
    integrityKey: deriveSessionIntegrityKey(claims.jti),
  };
}

export async function requireAuth(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new HttpError(401, "Sua sessão expirou ou você não está conectado. Entre novamente no sistema.");
  }
  return user;
}

export function hasPermission(user: AuthUser, permissionCode: string): boolean {
  if (user.role === "ADMIN") return true;
  return user.permissions.includes(permissionCode);
}

export function requirePermission(user: AuthUser, permissionCode: string, message?: string): void {
  if (!hasPermission(user, permissionCode)) {
    throw new HttpError(
      403,
      message ?? "Você não possui permissão para realizar esta ação."
    );
  }
}

export function getAuthorizedClassIds(user: AuthUser): string[] | null {
  if (user.role === "ADMIN" || user.role === "COORDENACAO") return null;
  return user.assignedClassIds;
}

export function assertCanAccessClass(user: AuthUser, schoolClassId: string): void {
  if (user.role === "ADMIN" || user.role === "COORDENACAO") return;
  if (!user.assignedClassIds.includes(schoolClassId)) {
    throw new HttpError(403, "Você não possui acesso a esta turma.");
  }
}

export async function assertCanAccessStudent(user: AuthUser, studentId: string): Promise<void> {
  if (user.role === "ADMIN" || user.role === "COORDENACAO") return;
  if (user.assignedClassIds.length === 0) {
    throw new HttpError(403, "Você não possui turmas vinculadas para acessar este aluno.");
  }
  const enrollment = await prisma.enrollment.findFirst({
    where: {
      studentId,
      schoolClassId: { in: user.assignedClassIds },
      status: "ATIVA",
    },
    select: { id: true },
  });
  if (!enrollment) {
    throw new HttpError(403, "Este aluno não pertence às suas turmas autorizadas.");
  }
}

export function canEditGradeFor(user: AuthUser, schoolClassId: string, subjectId: string): boolean {
  if (user.role === "ADMIN") return true;
  if (!hasPermission(user, "grades.write")) return false;
  if (user.role === "COORDENACAO") return false;
  return user.teachingAssignments.some(
    (a) => a.schoolClassId === schoolClassId && a.subjectId === subjectId
  );
}

export function assertCanEditGrade(user: AuthUser, schoolClassId: string, subjectId: string): void {
  if (!canEditGradeFor(user, schoolClassId, subjectId)) {
    throw new HttpError(
      403,
      "Você só pode alterar notas das turmas e disciplinas atribuídas ao seu usuário."
    );
  }
}

export async function assertCanEditOccurrence(
  user: AuthUser,
  occurrence: { studentId: string; authorId: string; schoolClassId: string }
): Promise<void> {
  requirePermission(user, "occurrences.edit", "Você não possui permissão para corrigir registros.");
  if (user.role === "ADMIN" || user.role === "COORDENACAO") return;
  assertCanAccessClass(user, occurrence.schoolClassId);
  if (occurrence.authorId !== user.id) {
    throw new HttpError(
      403,
      "Professores só podem corrigir registros criados por eles mesmos. Solicite à coordenação caso precise alterar outro registro."
    );
  }
}

export function canViewRestrictedContacts(
  user: AuthUser,
  settings: Pick<SettingsPayload, "allowTeacherContactView">
): boolean {
  if (user.role === "ADMIN" || user.role === "COORDENACAO") return true;
  return settings.allowTeacherContactView && hasPermission(user, "students.contacts");
}

export function sanitizeStudentForUser<
  T extends {
    guardianPhone?: string | null;
    guardianEmail?: string | null;
    address?: string | null;
  },
>(student: T, user: AuthUser, settings: Pick<SettingsPayload, "allowTeacherContactView">): T & { contactsRestricted: boolean } {
  const allowed = canViewRestrictedContacts(user, settings);
  if (allowed) {
    return { ...student, contactsRestricted: false };
  }
  return {
    ...student,
    guardianPhone: null,
    guardianEmail: null,
    address: null,
    contactsRestricted: true,
  };
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof IntegrityError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("[COLÉGIO API ERROR]", error);
  return NextResponse.json(
    { error: "Ocorreu um erro interno ao processar sua solicitação. Tente novamente." },
    { status: 500 }
  );
}
