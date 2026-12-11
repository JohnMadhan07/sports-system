import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type LiveData } from "./api.ts";

const POLL_MS = 10_000;

/**
 * Live board data for one event. First load is page-level (full-screen loader), then it
 * refreshes quietly every 10 seconds while the tab is visible, and right away when the
 * tab comes back. `reload` refreshes now (after an organiser action).
 */
export function useLive(slug: string | undefined, opts: { quiet?: boolean; admin?: boolean } = {}) {
  const quiet = !!opts.quiet;
  const path = opts.admin ? `/admin/live/${slug}` : `/events/${slug}/live`;
  const [data, setData] = useState<LiveData | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const loaded = useRef(false);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!slug) return;
    const mine = ++seq.current;
    try {
      const d = await api<LiveData>(path, loaded.current || quiet ? { quiet: true } : { page: true });
      if (mine !== seq.current) return;
      setData(d);
      setError(null);
      setUpdatedAt(Date.now());
    } catch (e) {
      if (mine !== seq.current) return;
      setError(e instanceof ApiError ? e : new ApiError(0, "Couldn't reach the server."));
    } finally {
      loaded.current = true;
    }
  }, [slug, quiet, path]);

  useEffect(() => {
    loaded.current = false;
    setData(null);
    void load();
    const tick = () => document.visibilityState === "visible" && void load();
    const id = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      seq.current++;
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  return { data, error, updatedAt, reload: load };
}

/** Re-renders every `ms` so "updated 20s ago" style text stays current. */
export function useNow(ms = 5000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
