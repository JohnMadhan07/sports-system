import { useEffect, useState } from "react";
import { BRAND } from "./brand.ts";
import { Logo } from "./Logo.tsx";
import { Link, NavLink } from "react-router";
import Home from "./pages/Home.tsx";
import { useSession } from "./session.tsx";
import { formatDate, type EventSummary, type FeaturedLive } from "./api.ts";
import { AccountLink, navChip, navLink } from "./ui.tsx";
import { Leaderboard } from "./Leaderboard.tsx";
import { useApi } from "./useApi.ts";

const MARQUEE_OUTLINE = "Smash · Rally · Drop · ".repeat(8);
const MARQUEE_OUTLINE_2 = "Drop · Smash · Rally · ".repeat(8);
const MARQUEE_VOLT = "Rank up · ".repeat(16);
const TICKER = [
  "Ranked doubles",
  "Mixed doubles",
  "Verified results",
  "Grades A to E",
  "Chennai circuit",
  "Season one · Jan 2027",
];

// Grades from the rating design: letter derived from the rating number.
const GRADES = [
  { letter: "E", range: "Below 1300", height: "min-h-[140px]" },
  { letter: "D", range: "1300 – 1499", height: "min-h-[178px]" },
  { letter: "C", range: "1500 – 1699", height: "min-h-[216px]" },
  { letter: "B", range: "1700 – 1899", height: "min-h-[254px]", master: true },
  { letter: "A", range: "1900 and up", height: "min-h-[292px]", top: true },
];

const STEPS = [
  { title: "Pick an event", body: "Ranked doubles or mixed doubles, on the Chennai circuit." },
  { title: "Enter with your partner", body: "Register your pair before entries close." },
  { title: "Play your matches", body: "Full game scores are recorded and verified on court." },
  { title: "Watch your grade move", body: "Your rating updates after every ranked event." },
];


function Digits({ value, side, leading, tick }: { value: number; side: string; leading: boolean; tick: number }) {
  const s = String(value).padStart(2, "0");
  const tile =
    "digit flex h-[60px] w-12 items-center justify-center rounded-md border-t border-line-digit bg-surface-raised font-mono text-[40px] font-medium";
  return (
    <div className="flex gap-1.5" style={{ perspective: 400 }}>
      {[s[0], s[1]].map((d, i) => (
        <div
          key={`${side}${i}${d}${i === 1 ? tick : ""}`}
          className={`${tile} ${leading ? "text-volt [text-shadow:0_0_12px_rgba(255,229,0,0.6)]" : "text-ink"}`}
        >
          {d}
        </div>
      ))}
    </div>
  );
}

function LiveScore() {
  const [score, setScore] = useState({ a: 19, b: 17, tick: 0 });
  const { data: featured, reload } = useApi<FeaturedLive>("/events/live/featured", { quiet: true });
  const real = featured?.match ?? null;

  useEffect(() => {
    if (!featured) return;
    const id = setInterval(() => document.visibilityState === "visible" && reload(), 15_000);
    return () => clearInterval(id);
  }, [featured, reload]);

  useEffect(() => {
    if (real || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      setScore(({ a, b, tick }) => {
        if (a >= 21 || b >= 21) return { a: 0, b: 0, tick: tick + 1 };
        return Math.random() < 0.55 ? { a: a + 1, b, tick: tick + 1 } : { a, b: b + 1, tick: tick + 1 };
      });
    }, 2600);
    return () => clearInterval(id);
  }, [real]);

  const games = real?.games.length ? real.games : null;
  const cur = games ? games[games.length - 1]! : null;
  const a = cur ? cur[0] : score.a;
  const b = cur ? cur[1] : score.b;
  const tick = cur ? a + b : score.tick;

  const card = (
    <>
      <div className="flex justify-between font-mono text-xs text-ink-label">
        <span>
          <span className="live-dot text-volt" aria-hidden="true">●</span> LIVE · COURT {real ? real.court : 2}
        </span>
        <span>GAME {games ? games.length : 3} · TO 21</span>
      </div>
      <div className="mt-[18px] grid grid-cols-[1fr_auto] items-center gap-3.5" aria-label={`${real ? "Live" : "Sample"} score ${a} to ${b}`}>
        <div className="min-w-0 truncate text-[17px] font-semibold">{real ? real.team1 : "Pair A"}</div>
        <Digits value={a} side="a" leading={a >= b} tick={tick} />
        <div className="min-w-0 truncate text-[17px] font-semibold text-ink-label">{real ? real.team2 : "Pair B"}</div>
        <Digits value={b} side="b" leading={b > a} tick={tick} />
      </div>
      <div className="mt-4 flex justify-between gap-3 font-mono text-xs text-ink-label">
        {featured ? (
          <>
            <span className="min-w-0 truncate">{featured.event.name}{real?.category ? ` · ${real.category}` : ""}</span>
            <span className="shrink-0 text-volt">All courts →</span>
          </>
        ) : (
          <span>Sample score · live scoring on event days</span>
        )}
      </div>
    </>
  );
  const box = "block w-full max-w-[460px] flex-[1_1_380px] rounded-[14px] border border-line bg-surface px-6 py-[22px] text-ink no-underline";
  return featured ? (
    <Link to={`/t/${featured.event.slug}`} className={`${box} hover:border-volt`}>{card}</Link>
  ) : (
    <div className={box}>{card}</div>
  );
}

function EventList() {
  const { data: events, error } = useApi<EventSummary[]>("/events");
  const upcoming = events?.filter((e) => e.status !== "rated" && e.status !== "completed") ?? [];

  if (!events && !error) return <div className="mt-9 min-h-[100px] border-t border-line" />;
  if (!upcoming.length) {
    return (
      <>
        <div className="mt-9 border-t border-line">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line px-2 py-[26px]">
            <div className="w-[120px] font-mono text-sm text-ink-label">JAN 2027</div>
            <div className="flex-[1_1_260px]">
              <div className="text-2xl font-semibold">Season opener</div>
              <div className="mt-1 text-sm text-ink-label">Doubles and mixed doubles · 24 teams · Chennai</div>
            </div>
            <div className="rounded-[3px] border border-volt px-2.5 py-1.5 font-mono text-xs text-volt">BADMINTON · RANKED</div>
            <span className="rounded border-[1.5px] border-line-strong px-5 py-3 text-sm font-semibold text-ink-soft">Entries open soon</span>
          </div>
        </div>
        <p className="mt-5 font-mono text-[13px] text-ink-label">Date and venue will be announced here first.</p>
      </>
    );
  }
  return (
    <div className="mt-9 border-t border-line">
      {upcoming.map((e) => (
        <div key={e.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line px-2 py-[26px] hover:bg-surface-hover">
          <div className="w-[120px] font-mono text-sm uppercase text-ink-label">{formatDate(e.startsOn, { day: "numeric", month: "short" })}</div>
          <div className="flex-[1_1_260px]">
            <div className="text-2xl font-semibold">{e.name}</div>
            <div className="mt-1 text-sm text-ink-label">
              {[...new Set(e.categories?.map((c) => (c.kind === "mixed" ? "Mixed doubles" : "Doubles")))].join(" and ")} · {e.teamCap} teams
              {e.venue ? ` · ${e.venue}` : ""}
            </div>
          </div>
          <div className="rounded-[3px] border border-volt px-2.5 py-1.5 font-mono text-xs text-volt">
            {e.registrationOpen ? `${e.spotsLeft} PLACES LEFT` : e.status === "open" ? "FULL" : "ENTRIES CLOSED"}
          </div>
          <Link
            to={`/events/${e.slug}`}
            className={
              e.registrationOpen
                ? "rounded bg-volt px-5 py-3 text-sm font-semibold text-on-volt no-underline shadow-glow-sm hover:bg-volt-hover"
                : "rounded border-[1.5px] border-line-strong px-5 py-3 text-sm font-semibold text-ink-soft no-underline hover:border-ink-faint"
            }
          >
            {e.registrationOpen ? "Enter now" : "View event"}
          </Link>
        </div>
      ))}
    </div>
  );
}

const btnPrimary =
  "inline-flex min-h-11 items-center rounded bg-volt px-7 py-4 text-base font-semibold text-on-volt no-underline shadow-glow-md hover:bg-volt-hover";
const btnSecondary =
  "inline-flex min-h-11 items-center rounded border-[1.5px] border-line-strong px-[26px] py-[15px] text-base font-medium text-ink no-underline hover:border-ink-faint";
const sectionTitle = "m-0 font-display text-[2.5rem] font-normal leading-none sm:text-[3.5rem]";

export default function App() {
  const { me, loading } = useSession();
  if (loading) return <div className="min-h-screen bg-bg" />;
  if (me?.onboarded) return <Home me={me} />;
  return <Landing unfinished={!!me} />;
}

function Landing({ unfinished }: { unfinished?: boolean }) {
  return (
    <div className="min-h-screen overflow-hidden bg-bg text-ink">
      {unfinished && (
        <Link to="/welcome" className="block bg-volt px-6 py-2.5 text-center text-sm font-semibold text-on-volt no-underline">
          You're signed in. Finish your profile to enter events →
        </Link>
      )}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded focus:bg-volt focus:px-4 focus:py-2 focus:text-on-volt"
      >
        Skip to content
      </a>

      <nav className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-6 py-[26px] sm:px-8">
        <a href="/" className="flex items-center gap-3 font-display text-2xl text-volt no-underline">
          <Logo size={34} />
          {BRAND}
        </a>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 font-mono text-[13px] font-medium uppercase tracking-wide [&>*]:shrink-0">
          <NavLink to="/" end className={navLink}>Home</NavLink>
          <Link to="/events" className={navChip}>Events</Link>
          <Link to="/leaderboard" className={navChip}>Leaderboard</Link>
          <a href="#grades" className={`${navChip} hidden sm:inline`}>Grades</a>
          <AccountLink cta={false} />
          <a href="#events" className="rounded bg-volt px-[18px] py-[11px] font-medium text-on-volt no-underline shadow-glow-sm hover:bg-volt-hover">
            Play season one
          </a>
        </div>
      </nav>

      <div
        aria-hidden="true"
        className="mx-[-60px] mt-6 flex -rotate-4 flex-col gap-1 whitespace-nowrap font-display text-[4.5rem] uppercase leading-[1.02] sm:mt-10 sm:text-[7.5rem]"
      >
        <div className="overflow-hidden"><div className="mq-l text-outline inline-block">{MARQUEE_OUTLINE}</div></div>
        <div className="overflow-hidden"><div className="mq-r text-glow inline-block text-volt">{MARQUEE_VOLT}</div></div>
        <div className="overflow-hidden"><div className="mq-l text-outline inline-block">{MARQUEE_OUTLINE_2}</div></div>
      </div>

      <main id="main">
        <section className="mx-auto flex max-w-[1320px] flex-wrap items-end gap-12 px-6 pb-24 pt-16 sm:px-8 sm:pt-[72px]">
          <div className="min-w-0 flex-[999_1_520px]">
            <h1 className="m-0 font-display text-[2.25rem] font-normal leading-[1.1] sm:text-5xl">
              Chennai’s ranked league for badminton doubles.
            </h1>
            <p className="mt-5 max-w-[560px] text-lg leading-[1.55] text-ink-muted">
              Enter ranked events, win verified matches and watch your rating move. Every result counts toward
              your grade, like <span className="font-mono font-medium text-ink">C · 1612</span>.
            </p>
            <div className="mt-[30px] flex flex-wrap gap-3.5">
              <a href="#events" className={btnPrimary}>Find an event</a>
              <a href="#grades" className={btnSecondary}>How grades work</a>
            </div>
          </div>
          <LiveScore />
        </section>

        <div className="overflow-hidden whitespace-nowrap bg-volt py-3.5 font-mono text-[15px] font-medium uppercase text-on-volt">
          <div className="mq-f inline-block" aria-label={TICKER.join(", ")}>
            {[...TICKER, ...TICKER, ...TICKER, ...TICKER].map((t, i) => (
              <span key={i} aria-hidden="true">{t}&nbsp;&nbsp;✦&nbsp;&nbsp;</span>
            ))}
          </div>
        </div>

        <section id="events" className="mx-auto max-w-[1320px] scroll-mt-6 px-6 pb-10 pt-[110px] sm:px-8">
          <h2 className={sectionTitle}>Events</h2>
          <EventList />
        </section>

        <Leaderboard limit={8} />

        <section id="grades" className="mx-auto max-w-[1320px] scroll-mt-6 px-6 pb-20 pt-[60px] sm:px-8">
          <h2 className={sectionTitle}>The grades</h2>
          <p className="mt-5 max-w-[560px] text-lg leading-[1.55] text-ink-muted">
            Your rating is a number. Everyone starts near 1500, and it moves by tens after each result, faster in your first events. Your grade is the letter it falls in.
          </p>
          <div className="mt-9 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] items-end gap-4">
            {GRADES.map((g) => (
              <div
                key={g.letter}
                className={`flex flex-col justify-end rounded-[10px] p-6 ${g.height} ${
                  g.top
                    ? "bg-volt text-on-volt shadow-glow-lg"
                    : g.master
                      ? "border border-tier-master-border bg-surface"
                      : "border border-line bg-surface"
                }`}
              >
                <div className={`font-mono text-xs ${g.top ? "" : g.master ? "text-tier-master" : "text-ink-label"}`}>
                  {g.range}
                </div>
                <div className="mt-2 font-display text-[2.5rem] leading-none">{g.letter}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-[1320px] px-6 pb-[100px] pt-[60px] sm:px-8">
          <h2 className={sectionTitle}>New here?</h2>
          <ol className="m-0 mt-9 grid list-none grid-cols-[repeat(auto-fit,minmax(240px,1fr))] border-t border-line p-0">
            {STEPS.map((s, i) => (
              <li key={s.title} className="pr-6 pt-7">
                <div className="font-display text-5xl text-volt text-glow-sm">0{i + 1}</div>
                <div className="mt-3 text-[1.2rem] font-semibold">{s.title}</div>
                <div className="mt-2 text-[15px] leading-normal text-ink-muted">{s.body}</div>
              </li>
            ))}
          </ol>
        </section>

        <section id="join" className="relative overflow-hidden border-t border-line px-6 py-[110px] text-center sm:px-8">
          <div
            aria-hidden="true"
            className="absolute left-1/2 top-1/2 h-[500px] w-[900px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(255,229,0,0.16)_0%,rgba(255,229,0,0)_65%)]"
          />
          <h2 className="relative m-0 font-display text-[3rem] font-normal leading-none text-volt text-glow sm:text-[5rem]">
            Step on court.
          </h2>
          <p className="relative mx-auto mt-5 max-w-[480px] text-lg leading-normal text-ink-muted">
            Season one starts in January 2027 in Chennai. Entries open right here on the website.
          </p>
          <div className="relative mt-8 flex flex-wrap justify-center gap-3.5">
            <a href="#events" className={btnPrimary}>See the season opener</a>
            <a href="#grades" className={btnSecondary}>How grades work</a>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-5 p-8 font-mono text-[13px] text-ink-label">
          <div className="flex items-center gap-2.5 font-display text-xl text-volt"><Logo size={26} />{BRAND}</div>
          <div className="flex flex-wrap gap-[22px] uppercase">
            <Link to="/events" className="text-ink-label no-underline hover:text-ink">Events</Link>
            <Link to="/leaderboard" className="text-ink-label no-underline hover:text-ink">Leaderboard</Link>
            <a href="#grades" className="text-ink-label no-underline hover:text-ink">Grades</a>
          </div>
          <div>© 2026 {BRAND} · Chennai</div>
        </div>
      </footer>
    </div>
  );
}
