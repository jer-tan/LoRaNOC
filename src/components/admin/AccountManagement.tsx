"use client";

import { ChevronLeft, ChevronRight, LoaderCircle, RefreshCw, Search, Trash2, UserPlus, UsersRound, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import type { PlatformRole } from "@/lib/roles";

interface ManagedUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: PlatformRole;
  createdAt: string;
}

interface UsersResponse {
  users: ManagedUser[];
  total: number;
  page: number;
  pageSize: number;
}

type Notice = { type: "success" | "error"; text: string } | null;

async function readApiResponse<T>(response: Response, handleAccessFailure: (status: 401 | 403) => void): Promise<T> {
  if (response.status === 401) {
    handleAccessFailure(401);
    throw new Error("Session expired.");
  }
  if (response.status === 403) {
    handleAccessFailure(403);
    throw new Error("Administrator access is required.");
  }

  const body = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(body.error || "The request could not be completed.");
  return body as T;
}

function formatCreatedAt(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function AccountManagement({ currentUserId }: { currentUserId: string }) {
  const router = useRouter();
  const createDialogRef = useRef<HTMLDialogElement>(null);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [searchField, setSearchField] = useState<"email" | "name">("email");
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState<Notice>(null);
  const [createError, setCreateError] = useState("");

  const handleAccessFailure = useCallback((status: 401 | 403) => {
    router.replace(status === 401 ? "/login" : "/");
    router.refresh();
  }, [router]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setPage(1);
      setSearch(searchDraft.trim());
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [searchDraft]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadUsers() {
      setLoading(true);
      const params = new URLSearchParams({ page: String(page), field: searchField });
      if (search) params.set("q", search);

      try {
        const response = await fetch(`/api/admin/users?${params}`, {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await readApiResponse<UsersResponse>(response, handleAccessFailure);
        setUsers(data.users);
        setTotal(data.total);
        setPageSize(data.pageSize);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setNotice({ type: "error", text: error instanceof Error ? error.message : "Unable to load users." });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadUsers();
    return () => controller.abort();
  }, [handleAccessFailure, page, refreshKey, search, searchField]);

  function refreshUsers() {
    setNotice(null);
    setRefreshKey((value) => value + 1);
  }

  function openCreateDrawer() {
    setCreateError("");
    createDialogRef.current?.showModal();
  }

  function closeCreateDrawer() {
    if (!creating) createDialogRef.current?.close();
  }

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setCreateError("");
    const form = event.currentTarget;
    const values = new FormData(form);

    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: values.get("name"),
          email: values.get("email"),
          password: values.get("password"),
          role: values.get("role"),
        }),
      });
      await readApiResponse<{ success: true }>(response, handleAccessFailure);
      form.reset();
      createDialogRef.current?.close();
      setPage(1);
      setNotice({ type: "success", text: "Account created. The user can now sign in with the assigned credentials." });
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Unable to create user.");
    } finally {
      setCreating(false);
    }
  }

  async function changeRole(account: ManagedUser, role: PlatformRole) {
    if (role === account.role) return;
    const message = role === "admin"
      ? `Give ${account.name} administrator access?`
      : `Change ${account.name} to telemetry-only user access?`;
    if (!window.confirm(message)) return;

    setBusyUserId(account.id);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: account.id, role }),
      });
      await readApiResponse<{ success: true }>(response, handleAccessFailure);
      setNotice({ type: "success", text: `${account.name} is now ${role === "admin" ? "an administrator" : "a telemetry user"}.` });
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Unable to change role." });
    } finally {
      setBusyUserId(null);
    }
  }

  async function deleteUser(account: ManagedUser) {
    if (!window.confirm(`Delete ${account.name} (${account.email})? This permanently removes their account and sessions.`)) return;

    setBusyUserId(account.id);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: account.id }),
      });
      await readApiResponse<{ success: true }>(response, handleAccessFailure);
      setNotice({ type: "success", text: `${account.name}'s account was deleted.` });
      if (users.length === 1 && page > 1) setPage((value) => value - 1);
      else setRefreshKey((value) => value + 1);
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Unable to delete user." });
    } finally {
      setBusyUserId(null);
    }
  }

  const firstVisible = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastVisible = Math.min(page * pageSize, total);
  const hasNextPage = page * pageSize < total;

  return (
    <>
      <section className="panel accounts-panel" aria-labelledby="platform-users-title">
        <h2 id="platform-users-title" className="sr-only">Platform users</h2>
        <div className="toolbar account-toolbar">
          <div className="account-search">
            <Search size={14} className="text-muted" />
            <input value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder={`Search ${searchField}…`} aria-label={`Search users by ${searchField}`} />
          </div>
          <label className="sr-only" htmlFor="account-search-field">Search field</label>
          <select id="account-search-field" className="control account-search-field" value={searchField} onChange={(event) => { setSearchField(event.target.value as "email" | "name"); setPage(1); }}>
            <option value="email">Email</option>
            <option value="name">Name</option>
          </select>
          <div className="toolbar-spacer" />
          <span className="section-meta">{total} platform {total === 1 ? "user" : "users"}</span>
          <button className="icon-button" type="button" onClick={refreshUsers} aria-label="Refresh account list" title="Refresh account list" disabled={loading}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
          <button className="button primary" type="button" onClick={openCreateDrawer} aria-haspopup="dialog" aria-controls="create-account-drawer">
            <UserPlus size={15} /> Create account
          </button>
        </div>

        {notice ? <div className={`account-notice ${notice.type}`} role={notice.type === "error" ? "alert" : "status"}>{notice.text}</div> : null}

        <div className="table-scroll account-table-wrap">
          <table className="data-table account-table">
            <thead><tr><th>Name</th><th>Email</th><th>Access Level</th><th>Created</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={5}><div className="account-loading"><LoaderCircle size={18} className="animate-spin" /> Loading users…</div></td></tr> : null}
              {!loading && users.length === 0 ? <tr><td colSpan={5}><div className="account-empty"><UsersRound size={20} /><span>No users match this search.</span></div></td></tr> : null}
              {!loading ? users.map((account) => {
                const isCurrent = account.id === currentUserId;
                const busy = busyUserId === account.id;
                return (
                  <tr key={account.id}>
                    <td className="id-cell"><span className="account-name">{account.name}</span>{isCurrent ? <span className="current-user-badge">YOU</span> : null}</td>
                    <td className="mono account-email-cell">{account.email}</td>
                    <td>
                      <label className="sr-only" htmlFor={`role-${account.id}`}>Role for {account.name}</label>
                      <select id={`role-${account.id}`} className={`role-select ${account.role}`} value={account.role} onChange={(event) => void changeRole(account, event.target.value as PlatformRole)} disabled={busy || isCurrent}>
                        <option value="user">User</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="mono account-created">{formatCreatedAt(account.createdAt)}</td>
                    <td className="account-actions">
                      <button className="button danger account-delete" type="button" onClick={() => void deleteUser(account)} disabled={busy || isCurrent} aria-label={`Delete ${account.name}`} title={isCurrent ? "You cannot delete your own account" : `Delete ${account.name}`}>
                        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />}<span>Delete</span>
                      </button>
                    </td>
                  </tr>
                );
              }) : null}
            </tbody>
          </table>
        </div>

        <div className="account-pagination">
          <span className="mono">{firstVisible}–{lastVisible} of {total}</span>
          <div>
            <button className="icon-button" type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page === 1 || loading} aria-label="Previous users page"><ChevronLeft size={17} /></button>
            <button className="icon-button" type="button" onClick={() => setPage((value) => value + 1)} disabled={!hasNextPage || loading} aria-label="Next users page"><ChevronRight size={17} /></button>
          </div>
        </div>
      </section>

      <dialog
        className="account-drawer"
        id="create-account-drawer"
        ref={createDialogRef}
        aria-labelledby="create-account-title"
        onClose={(event) => {
          setCreateError("");
          event.currentTarget.querySelector("form")?.reset();
        }}
        onCancel={(event) => { if (creating) event.preventDefault(); }}
        onMouseDown={(event) => { if (event.target === event.currentTarget) closeCreateDrawer(); }}
      >
        <form className="account-drawer-form" onSubmit={createUser}>
          <header className="account-drawer-header">
            <div>
              <div className="eyebrow">Platform access</div>
              <h2 id="create-account-title" className="account-drawer-title">Create account</h2>
              <p>Assign sign-in credentials and an initial access level.</p>
            </div>
            <button className="icon-button" type="button" onClick={closeCreateDrawer} disabled={creating} aria-label="Close create account drawer"><X size={18} /></button>
          </header>

          <div className="account-drawer-body">
            {createError ? <div className="account-notice error drawer-notice" role="alert">{createError}</div> : null}
            <div className="form-field">
              <label htmlFor="account-name">Name</label>
              <input id="account-name" name="name" autoComplete="name" autoFocus required maxLength={100} placeholder="Researcher name" />
            </div>
            <div className="form-field">
              <label htmlFor="account-email">Email</label>
              <input id="account-email" name="email" type="email" autoComplete="email" inputMode="email" required maxLength={254} placeholder="name@sunway.edu.my" />
            </div>
            <div className="form-field">
              <label htmlFor="account-password">Temporary password</label>
              <input id="account-password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
              <span className="form-hint">Use 12–128 characters and share it through a secure channel.</span>
            </div>
            <div className="form-field">
              <label htmlFor="account-role">Access level</label>
              <select id="account-role" name="role" className="control account-select" defaultValue="user">
                <option value="user">User · telemetry access</option>
                <option value="admin">Admin · telemetry and accounts</option>
              </select>
            </div>
          </div>

          <footer className="account-drawer-footer">
            <button className="button" type="button" onClick={closeCreateDrawer} disabled={creating}>Cancel</button>
            <button className="button primary" type="submit" disabled={creating}>
              {creating ? <LoaderCircle size={15} className="animate-spin" /> : <UserPlus size={15} />}
              {creating ? "Creating…" : "Create account"}
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
