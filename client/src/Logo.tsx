// The RyzTop mark: volt up chevron on a black rounded square (same as /favicon.svg).
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" className="shrink-0">
      <rect width="64" height="64" rx="12" fill="#0B0B0A" stroke="#FFE500" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14 42 32 24l18 18" fill="none" stroke="#FFE500" strokeWidth="9" strokeLinecap="square" />
    </svg>
  );
}
