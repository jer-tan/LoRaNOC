"use client";

import { Copy, Link2 } from "lucide-react";
import { useEffect, useState } from "react";

import type { DeviceIdentity } from "@/lib/operations-types";

type ShareLink = { active: boolean; url?: string };

export function DeviceShareLink({ deviceId, applicationId }: DeviceIdentity) {
  const endpoint = `/api/devices/${encodeURIComponent(deviceId)}/share-link?${new URLSearchParams({ applicationId: applicationId ?? "" })}`;
  const [share, setShare] = useState<ShareLink | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const status = busy ? "Updating link…" : message || (!share && !error ? "Checking link status…" : "");

  useEffect(() => {
    const controller = new AbortController();
    async function loadStatus() {
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (response.status === 401) throw new Error("Your session has expired. Sign in again to manage the link.");
        if (!response.ok) throw new Error("Unable to check link status.");
        const { active } = await response.json() as ShareLink;
        if (typeof active !== "boolean") throw new Error("Unable to check link status.");
        if (!controller.signal.aborted) setShare({ active });
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to check link status.");
      }
    }
    void loadStatus();
    return () => controller.abort();
  }, [endpoint, refresh]);

  async function updateLink(method: "POST" | "DELETE") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(endpoint, { method });
      if (response.status === 401) throw new Error("Your session has expired. Sign in again to manage the link.");
      if (!response.ok) throw new Error("Unable to update the link. Check its status and try again.");
      setShare(await response.json() as ShareLink);
      setMessage(method === "POST" ? "JSON link created." : "Link revoked.");
    } catch (failure) {
      setShare(null);
      setError(failure instanceof Error ? failure.message : "Unable to confirm the link update.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!share?.url) return;
    try {
      await navigator.clipboard.writeText(share.url);
      setMessage("Link copied.");
    } catch {
      setMessage("Select the URL to copy it.");
    }
  }

  return (
    <section className="panel api-guide-section" aria-labelledby="device-share-title">
      <div className="api-guide-heading device-share-heading">
        <div>
          <h2 id="device-share-title">Share latest reading</h2>
          <p>Anyone with the link can get this device’s latest reading as JSON without signing in.</p>
        </div>
        <div className="api-key-actions">
          <button className={`button${share?.active ? "" : " primary"}`} type="button" disabled={busy || share === null} onClick={() => updateLink("POST")}>
            <Link2 size={14} aria-hidden="true" /> {share?.active ? "Replace link" : "Generate JSON link"}
          </button>
          {share?.active ? <button className="button danger" type="button" disabled={busy} onClick={() => updateLink("DELETE")}>Revoke link</button> : null}
        </div>
      </div>
      {share?.active ? <p>{share.url ? "Save the URL now. It’s shown only once." : "Your link is active."} Replacing or revoking it disables the current URL.</p> : null}
      {share?.url ? (
        <div className="api-key-form">
          <label htmlFor="device-share-url">Public JSON URL</label>
          <div>
            <input id="device-share-url" className="control mono" value={share.url} readOnly onFocus={(event) => event.currentTarget.select()} />
            <button className="button" type="button" onClick={copyLink} disabled={busy}><Copy size={14} aria-hidden="true" /> Copy URL</button>
            <a className="button" href={share.url} target="_blank" rel="noreferrer">Open JSON</a>
          </div>
        </div>
      ) : null}
      {error ? <div className="api-key-error" role="alert">{error} <button type="button" onClick={() => { setError(""); setRefresh((value) => value + 1); }}>Check link status</button></div> : null}
      {status ? <p role="status">{status}</p> : null}
    </section>
  );
}
