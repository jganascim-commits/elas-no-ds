import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getSchoolSettings } from "@/lib/settings";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/entrar");
  }

  const settings = await getSchoolSettings();

  return (
    <AppShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarInitials: user.avatarInitials,
        teacherSpecialty: user.teacherSpecialty,
        permissions: user.permissions,
      }}
      schoolName={settings.schoolName}
    >
      {children}
    </AppShell>
  );
}
