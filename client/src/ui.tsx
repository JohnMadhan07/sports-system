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

/** Site nav link: readable at a glance, volt with an underline on the current section. */
export const navLink = ({ isActive }: { isActive: boolean }) =>
  `border-b-2 pb-1 no-underline ${isActive ? "border-volt text-volt" : "border-transparent text-ink-soft hover:text-ink"}`;

export function AccountLink() {
  const { me, loading } = useSession();
  if (loading) return null;
  return me ? (
    <span className="flex gap-[26px]">
      {me.isAdmin && (
        <NavLink to="/admin" className={navLink}>
          Organiser
        </NavLink>
      )}
      <NavLink to="/me" className={navLink}>
        {me.name ?? "My profile"}
      </NavLink>
    </span>
  ) : (
    <Link to="/login" className="text-ink-soft no-underline hover:text-ink">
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
        <div className="flex flex-wrap items-center gap-x-[26px] gap-y-3 font-mono text-[13px] font-medium uppercase tracking-wide">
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
