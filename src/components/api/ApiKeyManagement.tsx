"use client";

import { Check, Copy, KeyRound, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { API_KEY_LIFETIME_DAYS } from "@/lib/api-key-options";
import { authClient } from "@/lib/auth-client";

type KeySummary = { id: string; name: string | null; start: string | null; expiresAt: Date | string | null };

export function ApiKeyManagement() {
  const [keys, setKeys] = useState<KeySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<{ id: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [copyMessage, setCopyMessage] = useState("");

  useEffect(() => {
    let active = true;
    authClient.apiKey.list().then(({ data, error: failure }) => {
      if (!active) return;
      if (failure || !data) setListError("Unable to load API keys. Sign in again or retry.");
      else { setKeys(data.apiKeys); setListError(""); }
      setLoading(false);
    }).catch(() => {
      if (active) { setListError("Unable to load API keys. Check your connection and retry."); setLoading(false); }
    });
    return () => { active = false; };
  }, [refresh]);

  async function createKey(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const keyName = name.trim();
    if (!keyName || busy || loading || listError || created) return;
    setBusy(true);
    setError("");
    setCopyMessage("");
    try {
      const { data, error: failure } = await authClient.apiKey.create({ name: keyName });
      if (failure || !data?.key) throw new Error();
      setCreated({ id: data.id, key: data.key });
      setKeys((current) => [{ id: data.id, name: data.name, start: data.start, expiresAt: data.expiresAt }, ...current]);
      setName("");
    } catch {
      setError("Unable to create the API key. Check your session and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeKey(keyId: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data, error: failure } = await authClient.apiKey.delete({ keyId });
      if (failure || !data?.success) throw new Error();
      setKeys((current) => current.filter((item) => item.id !== keyId));
      setCreated((current) => current?.id === keyId ? null : current);
      setConfirmId(null);
    } catch {
      setError("Unable to revoke the API key. Check your session and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copyKey() {
    if (!created) return;
    try { await navigator.clipboard.writeText(created.key); setCopyMessage("API key copied"); }
    catch { setCopyMessage("Select the key text to copy it."); }
  }

  return (
    <section className="panel api-guide-section" aria-labelledby="access-title">
      <div className="field-label">01 / Access</div>
      <h2 id="access-title">Your API keys</h2>
      <p>Create a key for device discovery and readings. It expires after {API_KEY_LIFETIME_DAYS} days and can be revoked at any time.</p>

      <form className="api-key-form" onSubmit={createKey}>
        <label htmlFor="api-key-name">Key name</label>
        <div><input className="control" id="api-key-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={32} placeholder="e.g. Research script" required />
          <button className="button" type="submit" disabled={busy || loading || Boolean(listError) || Boolean(created) || !name.trim()}>
            {busy ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <KeyRound size={14} aria-hidden="true" />} Create key
          </button>
        </div>
      </form>

      {created ? <div className="api-key-created">
        <strong role="status">Save this key now</strong>
        <p>For security, the full key is shown only once.</p>
        <code>{created.key}</code>
        <div><button className="button api-copy" type="button" onClick={copyKey}>{copyMessage === "API key copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} Copy key</button>
          <button className="button api-copy" type="button" onClick={() => { setCreated(null); setCopyMessage(""); }}>Done</button></div>
        <span role="status">{copyMessage}</span>
      </div> : null}

      {listError ? <div className="api-key-error" role="alert">{listError} {loading ? null : <button type="button" onClick={() => { setLoading(true); setRefresh((value) => value + 1); }}>Retry</button>}</div> : null}
      {error ? <div className="api-key-error" role="alert">{error}</div> : null}
      {loading ? <p className="api-key-empty">Loading your keys…</p> : listError ? null : keys.length === 0 ? <p className="api-key-empty">No API keys yet.</p> : (
        <ul className="api-key-list" aria-label="Your API keys">
          {keys.map((key) => <li key={key.id}>
            <div className="api-key-description"><strong>{key.name ?? "API key"}</strong><span className="mono">{key.start ? `${key.start}…` : "Key"}</span>
              <small>{key.expiresAt ? `Expires ${new Date(key.expiresAt).toLocaleDateString()}` : "No expiry"}</small></div>
            {confirmId === key.id ? <div className="api-key-actions"><button type="button" className="button danger api-copy" disabled={busy} onClick={() => revokeKey(key.id)}>Confirm revoke</button><button type="button" className="button api-copy" disabled={busy} onClick={() => setConfirmId(null)}>Cancel</button></div>
              : <button type="button" className="button api-copy" disabled={busy} onClick={() => setConfirmId(key.id)}>Revoke</button>}
          </li>)}
        </ul>
      )}
    </section>
  );
}
