import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api.ts";

/**
 * Loads a GET endpoint; `reload` re-fetches. `path` null skips loading.
 * The first load is page-level (full-screen loader); later fetches (filters,
 * reloads) keep the page visible and report `fetching` instead. With `quiet`
 * no loader shows at all and the caller renders its own (e.g. a skeleton).
 */
export function useApi<T>(path: string | null, opts: { quiet?: boolean } = {}) {
  const quiet = !!opts.quiet;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const loaded = useRef(false);

  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>(path, quiet ? { quiet } : { page: !loaded.current })
      .then((d) => live && (setData(d), setError(null)))
      .catch((e) => live && setError(e instanceof ApiError ? e : new ApiError(0, "Couldn't reach the server.")))
      .finally(() => {
        loaded.current = true;
        if (live) setDoneKey(`${path}#${tick}`);
      });
    return () => {
      live = false;
    };
  }, [path, tick, quiet]);

  const fetching = !!path && doneKey !== `${path}#${tick}`;
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, fetching, reload };
}
