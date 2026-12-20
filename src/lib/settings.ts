import { prisma } from "./prisma";

export interface SettingsPayload {
  id: string;
  schoolName: string;
  currentSchoolYear: number;
  minPassingAverage: number;
  attentionMinAverage: number;
  maxTrimesterGrade: number;
  allowTeacherContactView: boolean;
  updatedAt: Date;
  updatedById: string | null;
}

export async function getSchoolSettings(): Promise<SettingsPayload> {
  const existing = await prisma.schoolSettings.findUnique({
    where: { id: "default" },
  });
  if (existing) return existing;

  return prisma.schoolSettings.create({
    data: {
      id: "default",
      schoolName: "COLÉGIO",
      currentSchoolYear: 2026,
      minPassingAverage: 60,
      attentionMinAverage: 50,
      maxTrimesterGrade: 100,
      allowTeacherContactView: false,
    },
  });
}
