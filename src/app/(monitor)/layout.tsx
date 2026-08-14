import { AppShell } from "@/components/layout/AppShell";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export default async function MonitorLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  return <AppShell session={session}>{children}</AppShell>;
}
