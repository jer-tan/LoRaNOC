import { RadioTower } from "lucide-react";
import Link from "next/link";

import { UserMenu } from "@/components/auth/UserMenu";
import type { AuthSession } from "@/lib/auth";

export function AppShell({ session, children }: { session: AuthSession; children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <header className="console-header">
        <div className="console-header-inner">
          <Link className="brand-lockup" href="/">
            <span className="brand-mark"><RadioTower size={17} /></span>
            <span>
              <span className="brand-title">LoRaWAN Monitor</span>
              <span className="brand-subtitle mono">The Things Network → Neon</span>
            </span>
          </Link>
          <nav className="console-nav" aria-label="Primary navigation">
            <Link href="/">Uplinks</Link>
            <Link href="/devices">Devices</Link>
          </nav>
          <div className="header-spacer" />
          <UserMenu name={session.user.name || "Operator"} email={session.user.email} />
        </div>
      </header>
      <main className="console-main">{children}</main>
    </div>
  );
}
