"use client";

import { useCallback, useEffect, useState } from "react";

export function useOperationsResource<T>(url: string, initial?: T, polling = true) {
  const [data, setData] = useState<T | undefined>(initial);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!initial);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    let firstLoad = true;
    async function load() {
      if (stopped) return;
      if (!firstLoad && document.hidden && polling) { timer = setTimeout(load, 30000); return; }
      firstLoad = false;
      controller = new AbortController();
      setLoading(true);
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (response.status === 401) { window.location.replace("/login"); return; }
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || result.error || "Unable to load data.");
        if (!stopped) { setData(result as T); setError(""); }
      } catch (failure) {
        if (!stopped && !(failure instanceof DOMException && failure.name === "AbortError")) setError(failure instanceof Error ? failure.message : "Unable to load data.");
      } finally {
        if (!stopped) { setLoading(false); if (polling) timer = setTimeout(load, 30000); }
      }
    }
    void load();
    return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
  }, [url, version, polling]);
  return { data, error, loading, refresh };
}
