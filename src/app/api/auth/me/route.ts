import { NextResponse } from "next/server";
import { requireAuth, handleApiError } from "@/lib/auth";
import { getSchoolSettings } from "@/lib/settings";

export async function GET() {
  try {
    const user = await requireAuth();
    const settings = await getSchoolSettings();
    const { integrityKey, sessionJti: _jti, ...publicUser } = user;
    void _jti;
    return NextResponse.json(
      {
        user: publicUser,
        integrityKey,
        settings: {
          schoolName: settings.schoolName,
          currentSchoolYear: settings.currentSchoolYear,
          minPassingAverage: settings.minPassingAverage,
          attentionMinAverage: settings.attentionMinAverage,
          maxTrimesterGrade: settings.maxTrimesterGrade,
          allowTeacherContactView: settings.allowTeacherContactView,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
