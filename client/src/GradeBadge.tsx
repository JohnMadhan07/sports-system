/** Hexagon grade badge: volt letter when graded, a faint "?" when not. */
export function GradeBadge({ grade, size = "lg", decorative }: { grade: string | null; size?: "xs" | "sm" | "lg"; decorative?: boolean }) {
  const box = size === "xs" ? "size-6" : size === "sm" ? "size-8 sm:size-9" : "size-11 sm:size-14";
  const text = size === "xs" ? "text-[10px]" : size === "sm" ? "text-[13px] sm:text-sm" : "text-xl sm:text-2xl";
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center ${box}`}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": grade ? `Grade ${grade}` : "Unrated" })}
    >
      <svg viewBox="0 0 56 56" className="absolute inset-0 size-full" aria-hidden>
        <polygon
          points="28,3 50,15.5 50,40.5 28,53 6,40.5 6,15.5"
          fill={grade ? "rgba(255,229,0,0.08)" : "none"}
          stroke={grade ? "var(--color-volt)" : "var(--color-ink-faint)"}
          strokeWidth={size === "lg" ? 2 : size === "sm" ? 3 : 3.5}
          strokeLinejoin="round"
        />
      </svg>
      <span className={`relative font-display leading-none ${text} ${grade ? "text-volt" + (size === "lg" ? " text-glow-sm" : "") : "text-ink-faint"}`}>
        {grade ?? "?"}
      </span>
    </span>
  );
}
