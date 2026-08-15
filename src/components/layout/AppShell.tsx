import Link from "next/link";

import { UserMenu } from "@/components/auth/UserMenu";
import { FcriLockup } from "@/components/layout/FcriLockup";
import type { AuthSession } from "@/lib/auth";

export function AppShell({ session, children }: { session: AuthSession; children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <header className="console-header">
        <div className="institution-bar">
          <div className="institution-bar-inner">
            <span>FCRI Research Infrastructure</span>
            <span className="institution-context">Urban Sensing Observatory</span>
          </div>
        </div>
        <div className="console-header-inner">
          <Link className="brand-lockup" href="/">
            <FcriLockup />
            <span className="product-lockup">
              <span className="brand-title">Urban Sensing Observatory</span>
              <span className="brand-subtitle mono">LoRaWAN telemetry · live evidence</span>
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
