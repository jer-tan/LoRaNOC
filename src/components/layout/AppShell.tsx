import Link from "next/link";

import { UserMenu } from "@/components/auth/UserMenu";
import { FcriLockup } from "@/components/layout/FcriLockup";
import type { AuthSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";

export function AppShell({ session, children }: { session: AuthSession; children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <header className="console-header">
        <div className="institution-bar">
          <div className="institution-bar-inner">
            <span>FCRI Research Infrastructure</span>
            <span className="institution-context">Urban Heat Island Observatory</span>
          </div>
        </div>
        <div className="console-header-inner">
          <Link className="brand-lockup" href="/">
            <FcriLockup />
            <span className="product-lockup">
              <span className="brand-title text-lg leading-tight font-[650] tracking-[-0.025em] xl:text-xl">
                Urban Heat Island Observatory
              </span>
            </span>
          </Link>
          <nav className="console-nav" aria-label="Primary navigation">
            <Link href="/">Uplinks</Link>
            <Link href="/devices">Devices</Link>
            <Link href="/api-docs">API docs</Link>
            {isAdminRole(session.user.role) ? <Link href="/accounts">Accounts</Link> : null}
          </nav>
          <div className="header-spacer" />
          <UserMenu name={session.user.name || "Operator"} email={session.user.email} canManageAccounts={isAdminRole(session.user.role)} />
        </div>
      </header>
      <main className="console-main">{children}</main>
    </div>
  );
}
