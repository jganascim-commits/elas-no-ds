export type GradeStatus = "APROVADO" | "ATENCAO" | "ABAIXO_MEDIA";

export interface GradeThresholdSettings {
  minPassingAverage: number;
  attentionMinAverage: number;
  maxTrimesterGrade: number;
}

export interface GradeCalculation {
  finalSum: number;
  annualAverage: number;
  status: GradeStatus;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateTrimesterGrades(
  trimester1: number | null | undefined,
  trimester2: number | null | undefined,
  trimester3: number | null | undefined,
  settings: Pick<GradeThresholdSettings, "minPassingAverage" | "attentionMinAverage">
): GradeCalculation {
  const t1 = trimester1 ?? 0;
  const t2 = trimester2 ?? 0;
  const t3 = trimester3 ?? 0;
  const finalSum = round2(t1 + t2 + t3);
  const annualAverage = round2(finalSum / 3);

  let status: GradeStatus;
  if (annualAverage >= settings.minPassingAverage) {
    status = "APROVADO";
  } else if (annualAverage >= settings.attentionMinAverage) {
    status = "ATENCAO";
  } else {
    status = "ABAIXO_MEDIA";
  }

  return {
    finalSum,
    annualAverage,
    status,
  };
}

export function getGradeStatusFromAverage(
  annualAverage: number,
  settings: Pick<GradeThresholdSettings, "minPassingAverage" | "attentionMinAverage">
): GradeStatus {
  if (annualAverage >= settings.minPassingAverage) return "APROVADO";
  if (annualAverage >= settings.attentionMinAverage) return "ATENCAO";
  return "ABAIXO_MEDIA";
}

export function formatGradePtBr(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatPointsPtBr(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const rounded = round2(value);
  return Number.isInteger(rounded)
    ? rounded.toLocaleString("pt-BR")
    : rounded.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
}

export function parseGradeInput(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? round2(raw) : null;
  }
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const normalized = trimmed.replace(",", ".");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return round2(parsed);
}
