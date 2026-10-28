"use client";

import { BookOpen, ChevronDown, LogOut, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";

export function UserMenu({ name, email, canManageAccounts }: { name: string; email: string; canManageAccounts: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    function close(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  async function handleSignOut() {
    setBusy(true);
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="user-menu" ref={rootRef}>
      <button className="user-trigger" type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-haspopup="menu">
        <span className="avatar" aria-hidden="true">{(name || email).slice(0, 1).toUpperCase()}</span>
        <span className="user-copy">
          <span className="user-name">{name}</span>
          <span className="user-email">{email}</span>
        </span>
        <ChevronDown size={14} className="text-muted" />
      </button>
      {open ? (
        <div className="user-popover" role="menu">
          <Link className="menu-item" href="/api-docs" role="menuitem" onClick={() => setOpen(false)}><BookOpen size={15} /> API documentation</Link>
          {canManageAccounts ? <Link className="menu-item" href="/accounts" role="menuitem" onClick={() => setOpen(false)}><UsersRound size={15} /> Manage accounts</Link> : null}
          <div className="menu-divider" />
          <button className="menu-item danger" type="button" role="menuitem" onClick={handleSignOut} disabled={busy}>
            <LogOut size={15} /> {busy ? "Signing out…" : "Sign Out"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
