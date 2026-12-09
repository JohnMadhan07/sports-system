import { useEffect, useState } from "react";
import { beginPending, hasSettled, usePendingCount } from "./pending.ts";

/**
 * RyzTop neon loader: the logo's up chevron traced in volt with a pulsing
 * neon glow, centred full-screen. Styles live in client/index.html, which also
 * holds a static copy shown before the JS bundle arrives; keep markup in step.
 * `boot` skips the short fade-in delay (used until the first load settles, so
 * the static copy hands over without a gap).
 */
export function Loader({ boot }: { boot?: boolean }) {
  return (
    <div className={boot ? "rz-loader rz-loader--boot" : "rz-loader"} role="status" aria-live="polite">
      <svg className="rz-loader__arrow" viewBox="0 0 64 64" aria-hidden="true">
        <path className="rz-loader__track" d="M14 42 32 24l18 18" pathLength={100} />
        <path className="rz-loader__beam" d="M14 42 32 24l18 18" pathLength={100} />
      </svg>
      <span className="rz-sr">Loading</span>
    </div>
  );
}

/** Small inline arrow with a glow pulse, for a section refreshing in place. */
export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <svg className="rz-spin" viewBox="0 0 64 64" role="img" aria-label={label}>
      <path d="M14 42 32 24l18 18" />
    </svg>
  );
}

/**
 * Shows the loader whenever page-level work (first load, page chunk, a page's
 * initial data) is pending. It lingers a
 * moment after the count drops to zero so back-to-back work (session check,
 * then page chunk, then page data) reads as one load instead of flickering.
 */
export function GlobalLoader() {
  const pending = usePendingCount() > 0;
  // null = hidden; otherwise whether this showing started during the first load.
  const [shown, setShown] = useState<{ boot: boolean } | null>({ boot: true });
  useEffect(() => {
    const t = setTimeout(() => setShown(pending ? (s) => s ?? { boot: !hasSettled() } : null), pending ? 0 : 180);
    return () => clearTimeout(t);
  }, [pending]);
  if (!shown && !pending) return null;
  return <Loader boot={shown?.boot ?? !hasSettled()} />;
}

/** Counts as pending while mounted (the Suspense fallback for lazy pages). */
export function Pending() {
  useEffect(() => beginPending(), []);
  return null;
}
