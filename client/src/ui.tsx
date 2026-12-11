import type { ReactNode } from "react";
import { Link, NavLink } from "react-router";
import { BRAND } from "./brand.ts";
import { Logo } from "./Logo.tsx";
import { useSession } from "./session.tsx";

export const btnPrimary =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded border-0 bg-volt px-7 py-3.5 text-base font-semibold text-on-volt no-underline shadow-glow-md hover:bg-volt-hover disabled:cursor-not-allowed disabled:opacity-50";
export const btnSecondary =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded border-[1.5px] border-line-strong bg-transparent px-[26px] py-3 text-base font-medium text-ink no-underline hover:border-ink-faint";
export const input =
  "min-h-12 w-full min-w-0 max-w-full appearance-none [&::-webkit-date-and-time-value]:text-left rounded border border-line-strong bg-surface px-4 py-3 text-base text-ink placeholder:text-ink-faint focus:border-volt focus:outline-none";
export const label = "font-mono text-xs uppercase text-ink-label";

/** Site nav: each link is a bordered chip so it reads as a menu at a glance; the current one is volt. */
const chip = "inline-flex min-h-9 items-center rounded-full border px-3 no-underline sm:px-3.5";
export const navChip = `${chip} border-line-strong text-ink hover:border-ink-faint`;
export const navLink = ({ isActive }: { isActive: boolean }) =>
  `${chip} ${isActive ? "border-volt text-volt" : "border-line-strong text-ink hover:border-ink-faint"}`;
export const navCta = `${chip} border-volt bg-volt font-semibold text-on-volt hover:bg-volt-hover`;

/** cta: Sign in as a filled button (off where the page has its own main button). */
export function AccountLink({ cta = true }: { cta?: boolean }) {
  const { me, loading } = useSession();
  if (loading) return null;
  return me ? (
    <>
      {me.isAdmin && (
        <NavLink to="/admin" className={navLink}>
          Organiser
        </NavLink>
      )}
      <NavLink to="/me" className={navLink}>
        {me.name ?? "My profile"}
      </NavLink>
    </>
  ) : (
    <Link to="/login" className={cta ? navCta : navChip}>
      Sign in
    </Link>
  );
}

export function Shell({ children, narrow }: { children: ReactNode; narrow?: boolean }) {
  return (
    <div className="min-h-screen bg-bg text-ink">
      <nav className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-6 py-[26px] sm:px-8">
        <Link to="/" className="flex items-center gap-3 font-display text-2xl text-volt no-underline">
          <Logo size={34} />
          {BRAND}
        </Link>
        <div className="-mx-6 flex max-w-[calc(100%+3rem)] items-center gap-1.5 overflow-x-auto px-6 font-mono text-[11px] font-medium uppercase tracking-wide [scrollbar-width:none] sm:mx-0 sm:max-w-none sm:gap-2 sm:px-0 sm:text-[13px] [&>*]:shrink-0">
          <NavLink to="/events" className={navLink}>Events</NavLink>
          <NavLink to="/leaderboard" className={navLink}>Leaderboard</NavLink>
          <AccountLink />
        </div>
      </nav>
      <main id="main" className={`mx-auto px-6 pb-24 pt-6 sm:px-8 ${narrow ? "max-w-[520px]" : "max-w-[1000px]"}`}>
        {children}
      </main>
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-3 text-sm text-[#ff8a7a]">
      {children}
    </p>
  );
}

export function Pill({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "volt" }) {
  return (
    <span
      className={`inline-block rounded-[3px] border px-2 py-1 font-mono text-[11px] uppercase ${
        tone === "volt" ? "border-volt text-volt" : "border-ink-faint text-ink-soft"
      }`}
    >
      {children}
    </span>
  );
}
