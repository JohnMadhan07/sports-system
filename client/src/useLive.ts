import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type LiveData } from "./api.ts";

/** While a match is on court. */
const POLL_LIVE_MS = 10_000;
/** Event running but every court is between matches. */
const POLL_IDLE_MS = 30_000;

/** How often to refresh, or null to stop: only a running event changes on its own. */
function pollEvery(d: LiveData | null) {
  if (!d) return POLL_LIVE_MS;
  if (d.event.status !== "in_progress") return null;
  return d.courts.some((c) => c.live) ? POLL_LIVE_MS : POLL_IDLE_MS;
}

/**
 * Live board data for one event. First load is page-level (full-screen loader), then it
 * refreshes quietly while the event runs (10 s with a match on court, 30 s between) and the tab is visible, and right away when the
 * tab comes back. `reload` refreshes now (after an organiser action).
 */
export function useLive(slug: string | undefined, opts: { quiet?: boolean; admin?: boolean; scorer?: boolean } = {}) {
  const quiet = !!opts.quiet;
  const path = opts.scorer ? `/score/live/${slug}` : opts.admin ? `/admin/live/${slug}` : `/events/${slug}/live`;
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
    return () => {
      seq.current++;
    };
  }, [load]);

  // Refresh on a timer only while the event is running (faster with a match on court),
  // never while the tab is hidden; coming back to the tab refreshes once.
  const every = pollEvery(data);
  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && void load();
    const id = every ? setInterval(tick, every) : undefined;
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load, every]);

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
