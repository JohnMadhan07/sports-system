/**
 * RyzTop neon loader: the logo's up chevron traced in volt with a pulsing
 * neon glow. Styles live in index.html (so the same loader shows before the
 * JS bundle arrives); keep the markup here in step with the copy there.
 *
 * - Default: full-screen overlay, for app start and page-level loading.
 * - `inline`: a compact block, for a section whose data is still loading.
 */
export function Loader({ inline, label = "Loading" }: { inline?: boolean; label?: string }) {
  return (
    <div className={inline ? "rz-loader rz-loader--inline" : "rz-loader"} role="status" aria-live="polite">
      <svg className="rz-loader__arrow" viewBox="0 0 64 64" aria-hidden="true">
        <path className="rz-loader__track" d="M14 42 32 24l18 18" pathLength={100} />
        <path className="rz-loader__beam" d="M14 42 32 24l18 18" pathLength={100} />
      </svg>
      <span className="rz-sr">{label}</span>
    </div>
  );
}
