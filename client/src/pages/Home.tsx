import type { ReactNode } from "react";
import { Link } from "react-router";
import { formatDate, KIND_LABEL, type EventSummary, type HomeData, type HomeEntry, type Me, type PlayerMatch } from "../api.ts";
import { ShareCardButton } from "../ShareCard.tsx";
import { useApi } from "../useApi.ts";
import { Pill, Shell, btnSecondary } from "../ui.tsx";
import { RatingCard } from "./Profile.tsx";

const h2 = "m-0 font-display text-2xl font-normal sm:text-[2rem]";
const RECENT = 6;

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-14">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className={h2}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const moreLink = (to: string, label: string) => (
  <Link to={to} className="font-mono text-[13px] uppercase text-volt">
    {label} →
  </Link>
);

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="mt-5 rounded-[10px] border border-dashed border-line px-5 py-6 text-[15px] text-ink-muted">{children}</p>
);

function entryState(e: HomeEntry): { label: string; tone: "volt" | "muted" } {
  if (e.event.status === "in_progress") return { label: "Playing now", tone: "volt" };
  if (e.status === "confirmed") return { label: "Confirmed", tone: "volt" };
  return { label: e.paymentStatus === "unpaid" ? "Fee due" : "Pending", tone: "muted" };
}

function MyEntries({ entries }: { entries: HomeEntry[] | undefined }) {
  if (!entries) return <div className="mt-5 min-h-[80px]" />;
  if (!entries.length) return <Empty>You haven’t entered an event yet. Pick one below with your partner.</Empty>;
  return (
    <ul className="m-0 mt-5 list-none border-t border-line p-0">
      {entries.map((e) => {
        const st = entryState(e);
        return (
          <li key={e.teamId} className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-2 py-5 hover:bg-surface-hover">
            <div className="w-[88px] font-mono text-sm uppercase text-ink-label">
              {e.event.startsOn ? formatDate(e.event.startsOn, { day: "numeric", month: "short" }) : "TBA"}
            </div>
            <div className="min-w-0 flex-[1_1_240px]">
              <Link to={`/events/${e.event.slug}`} className="text-lg font-semibold text-ink no-underline hover:text-volt">
                {e.event.name}
              </Link>
              <div className="mt-1 text-sm text-ink-label">
                {e.category ?? (e.kind ? KIND_LABEL[e.kind] : "Category to be set")} · with{" "}
                <Link to={`/p/${e.partner.id}`} className="text-ink-soft no-underline hover:text-volt">{e.partner.name}</Link>
                {e.event.venue ? ` · ${e.event.venue}` : ""}
              </div>
            </div>
            <Pill tone={st.tone}>{st.label}</Pill>
            {e.event.status !== "open" && (
              <Link to={`/events/${e.event.slug}`} className="font-mono text-[13px] uppercase text-volt">Draw →</Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function OpenEvents({ events, enteredSlugs }: { events: EventSummary[] | null; enteredSlugs: Set<string> | null }) {
  if (!events || !enteredSlugs) return <div className="mt-5 min-h-[80px]" />;
  const open = events.filter((e) => e.registrationOpen && !enteredSlugs.has(e.slug));
  if (!open.length) {
    return <Empty>No other events are taking entries right now. New events are announced here first.</Empty>;
  }
  return (
    <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
      {open.map((e) => (
        <div key={e.id} className="flex flex-col rounded-[14px] border border-line bg-surface p-6">
          <div className="flex items-center justify-between gap-3 font-mono text-xs uppercase text-ink-label">
            <span>{formatDate(e.startsOn, { day: "numeric", month: "short" })}</span>
            <span className="text-volt">{e.spotsLeft} places left</span>
          </div>
          <div className="mt-3 text-xl font-semibold">{e.name}</div>
          <div className="mt-1 text-sm text-ink-label">
            {e.categories?.map((c) => c.name).join(" · ") || "Doubles"}
            {e.venue ? ` · ${e.venue}` : ""}
            {e.feeRupees ? ` · ₹${e.feeRupees}` : ""}
          </div>
          <Link
            to={`/events/${e.slug}`}
            className="mt-5 inline-flex min-h-11 items-center justify-center self-start rounded bg-volt px-5 py-2.5 text-sm font-semibold text-on-volt no-underline shadow-glow-sm hover:bg-volt-hover"
          >
            Enter now
          </Link>
        </div>
      ))}
    </div>
  );
}

function RecentResults({ matches }: { matches: PlayerMatch[] | null }) {
  if (!matches) return <div className="mt-5 min-h-[80px]" />;
  if (!matches.length) return <Empty>Your verified match results will show here after your first ranked event.</Empty>;
  return (
    <ul className="m-0 mt-5 list-none border-t border-line p-0">
      {matches.slice(0, RECENT).map((m) => (
        <li key={m.matchId} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-2 py-3.5">
          <span className={`w-6 font-mono text-sm ${m.won ? "text-volt" : "text-ink-label"}`}>{m.won ? "W" : "L"}</span>
          <span className="min-w-0 flex-[1_1_260px] text-[15px]">
            with <Link to={`/p/${m.partner.id}`} className="text-ink no-underline hover:text-volt">{m.partner.name}</Link>{" "}
            <span className="text-ink-label">v</span> {m.opponents.map((o) => o.name).join(" / ")}
            <span className="ml-2 font-mono text-xs text-ink-label">
              <Link to={`/events/${m.event.slug}`} className="text-ink-label no-underline hover:text-ink">{m.event.name}</Link>
            </span>
          </span>
          <span className="font-mono text-sm text-ink-soft">
            {m.outcome === "walkover" ? "W/O" : m.games.map(([a, b]) => `${a}–${b}`).join(", ")}
            {m.outcome === "retired" ? " ret." : ""}
          </span>
          <span className={`w-14 text-right font-mono text-sm ${m.delta > 0 ? "text-volt" : "text-ink-soft"}`}>
            {m.delta > 0 ? "+" : m.delta < 0 ? "−" : "±"}
            {Math.abs(m.delta)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Home page for a signed-in, onboarded player. Visitors get the landing page instead. */
export default function Home({ me }: { me: Me }) {
  const { data: home } = useApi<HomeData>("/me/home");
  const { data: events } = useApi<EventSummary[]>("/events");
  const { data: matches } = useApi<PlayerMatch[]>(`/players/${me.id}/matches`);
  const first = (me.name ?? "").split(" ")[0] || "player";
  const next = home?.entries[0];
  const enteredSlugs = home ? new Set(home.entries.map((e) => e.event.slug)) : null;

  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-xs uppercase text-ink-label">Your home</div>
          <h1 className="m-0 mt-2 font-display text-[2.5rem] font-normal leading-[1.05] sm:text-[3.5rem]">Hi, {first}.</h1>
          {next && (
            <p className="mt-3 text-ink-muted">
              Next up: <Link to={`/events/${next.event.slug}`} className="text-ink no-underline hover:text-volt">{next.event.name}</Link>
              {next.event.startsOn ? `, ${formatDate(next.event.startsOn, { weekday: "short", day: "numeric", month: "short" })}` : ""}.
            </p>
          )}
        </div>
      </div>

      {me.ratings.length ? (
        <div className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
          {me.ratings.map((r) => (
            <RatingCard key={r.kind} r={r} rank={home ? (home.ranks[r.kind] ?? null) : undefined} />
          ))}
        </div>
      ) : (
        <Empty>Your rating appears once your profile is set up.</Empty>
      )}

      <Section title="Your entries" action={moreLink("/events", "All events")}>
        <MyEntries entries={home?.entries} />
      </Section>

      <Section title="Open for entries">
        <OpenEvents events={events} enteredSlugs={enteredSlugs} />
      </Section>

      <Section title="Recent results" action={matches && matches.length > RECENT ? moreLink("/me", "All matches") : undefined}>
        <RecentResults matches={matches} />
      </Section>

      <Section title="Quick links">
        <div className="mt-5 flex flex-wrap gap-3">
          <Link to="/me" className={btnSecondary}>My profile</Link>
          <Link to={`/p/${me.id}`} className={btnSecondary}>Public profile</Link>
          <Link to="/leaderboard" className={btnSecondary}>Leaderboard</Link>
          <Link to="/events" className={btnSecondary}>All events</Link>
          {me.isAdmin && <Link to="/admin" className={btnSecondary}>Organiser</Link>}
        </div>
        <ShareCardButton name={me.name ?? ""} playerId={me.id} ratings={me.ratings} />
      </Section>
    </Shell>
  );
}
