import { useEffect, useState } from "react";
import { BRAND } from "./brand.ts";
import { Link } from "react-router";
import { formatDate, type EventSummary } from "./api.ts";
import { AccountLink } from "./ui.tsx";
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

type Category = "doubles" | "mixed";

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

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      setScore(({ a, b, tick }) => {
        if (a >= 21 || b >= 21) return { a: 0, b: 0, tick: tick + 1 };
        return Math.random() < 0.55 ? { a: a + 1, b, tick: tick + 1 } : { a, b: b + 1, tick: tick + 1 };
      });
    }, 2600);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="w-full max-w-[460px] flex-[1_1_380px] rounded-[14px] border border-line bg-surface px-6 py-[22px]">
      <div className="flex justify-between font-mono text-xs text-ink-label">
        <span>
          <span className="live-dot text-volt" aria-hidden="true">●</span> LIVE · COURT 2
        </span>
        <span>GAME 3 · TO 21</span>
      </div>
      <div className="mt-[18px] grid grid-cols-[1fr_auto] items-center gap-3.5" aria-label={`Sample score ${score.a} to ${score.b}`}>
        <div className="text-[17px] font-semibold">Pair A</div>
        <Digits value={score.a} side="a" leading={score.a >= score.b} tick={score.tick} />
        <div className="text-[17px] font-semibold text-ink-label">Pair B</div>
        <Digits value={score.b} side="b" leading={score.b > score.a} tick={score.tick} />
      </div>
      <div className="mt-4 font-mono text-xs text-ink-label">Sample score · live scoring coming soon</div>
    </div>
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

type BoardRow = { name: string; rating: number; change: number; played: number };

// Mock leaderboard shown until real ratings exist. Labelled as sample data on the page.
const SAMPLE_BOARD: Record<Category, BoardRow[]> = {
  doubles: [
    { name: "Karthik Subramanian", rating: 1962, change: 14, played: 18 },
    { name: "Arvind Raghavan", rating: 1918, change: 9, played: 15 },
    { name: "Vignesh Murugan", rating: 1874, change: -12, played: 21 },
    { name: "Pradeep Natarajan", rating: 1821, change: 23, played: 12 },
    { name: "Sanjay Krishnan", rating: 1776, change: 0, played: 16 },
    { name: "Harish Venkatesan", rating: 1708, change: -19, played: 14 },
    { name: "Rahul Iyer", rating: 1684, change: 126, played: 9 },
    { name: "Manoj Balaji", rating: 1612, change: 18, played: 11 },
  ],
  mixed: [
    { name: "Divya Ramesh", rating: 1931, change: 21, played: 14 },
    { name: "Karthik Subramanian", rating: 1887, change: 11, played: 13 },
    { name: "Priya Shankar", rating: 1843, change: -16, played: 17 },
    { name: "Aishwarya Senthil", rating: 1795, change: 34, played: 10 },
    { name: "Naveen Kumar", rating: 1722, change: -27, played: 12 },
    { name: "Lakshmi Narayanan", rating: 1659, change: 8, played: 8 },
    { name: "Meera Chandrasekar", rating: 1583, change: 142, played: 9 },
    { name: "Gokul Prakash", rating: 1514, change: -6, played: 7 },
  ],
};

function gradeOf(rating: number) {
  if (rating >= 1900) return "A";
  if (rating >= 1700) return "B";
  if (rating >= 1500) return "C";
  if (rating >= 1300) return "D";
  return "E";
}

function Change({ value }: { value: number }) {
  const label = value === 0 ? "±0" : `${value > 0 ? "▲" : "▼"} ${Math.abs(value)}`;
  const tone = value > 0 ? "text-volt" : value < 0 ? "text-ink-soft" : "text-ink-label";
  return (
    <span className={`w-16 text-right font-mono text-xs ${tone}`} aria-label={`Change ${value >= 0 ? "+" : ""}${value}`}>
      {label}
    </span>
  );
}

function Leaderboard() {
  const [category, setCategory] = useState<Category>("doubles");
  const tabs: { id: Category; label: string }[] = [
    { id: "doubles", label: "Doubles" },
    { id: "mixed", label: "Mixed" },
  ];
  const rows = SAMPLE_BOARD[category];

  return (
    <section id="leaderboard" className="mx-auto max-w-[1320px] scroll-mt-6 px-6 py-20 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <h2 className="m-0 font-display text-[2.5rem] leading-none sm:text-[3.5rem]">Leaderboard</h2>
        <div role="tablist" aria-label="Rating category" className="flex gap-1.5 rounded-md border border-line bg-surface p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={category === t.id}
              onClick={() => setCategory(t.id)}
              className={`min-h-11 cursor-pointer rounded px-[18px] py-2.5 font-mono text-[13px] uppercase ${
                category === t.id ? "bg-volt text-on-volt" : "bg-transparent text-ink-soft hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
        {rows.slice(0, 3).map((p, i) => (
          <div
            key={`${category}${p.name}`}
            className={
              i === 0
                ? "rounded-[14px] border border-volt bg-[#171714] p-6 shadow-glow-card"
                : "rounded-[14px] border border-line bg-surface p-6"
            }
          >
            <div className="flex items-start justify-between">
              <div className={`font-display text-5xl leading-none ${i === 0 ? "text-volt text-glow-sm" : "text-ink-faint"}`}>
                0{i + 1}
              </div>
              <Change value={p.change} />
            </div>
            <div className="mt-[22px] text-[1.35rem] font-semibold">{p.name}</div>
            <div className="mt-1.5 font-mono text-sm text-ink-label">
              {gradeOf(p.rating)} · {p.rating} · {p.played} matches
            </div>
          </div>
        ))}
      </div>
      <ol className="m-0 mt-4 list-none border-t border-line p-0" start={4}>
        {rows.slice(3).map((p, i) => (
          <li
            key={`${category}${p.name}`}
            className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line px-2 py-4 hover:bg-surface-hover"
          >
            <span className="w-10 font-display text-2xl text-ink-faint">{String(i + 4).padStart(2, "0")}</span>
            <span className="flex-[1_1_180px] text-lg font-semibold">{p.name}</span>
            <span className="font-mono text-sm text-ink-label">{p.played} matches</span>
            <span className="w-20 font-mono text-sm text-ink">
              {gradeOf(p.rating)} · {p.rating}
            </span>
            <Change value={p.change} />
          </li>
        ))}
      </ol>
      <p className="mt-5 font-mono text-[13px] text-ink-label">
        <span className="mr-2 rounded-[3px] border border-ink-faint px-2 py-1 text-ink-soft">SAMPLE DATA</span>
        Real rankings start after the first ranked event. Only verified results change ratings.
      </p>
    </section>
  );
}

const btnPrimary =
  "inline-flex min-h-11 items-center rounded bg-volt px-7 py-4 text-base font-semibold text-on-volt no-underline shadow-glow-md hover:bg-volt-hover";
const btnSecondary =
  "inline-flex min-h-11 items-center rounded border-[1.5px] border-line-strong px-[26px] py-[15px] text-base font-medium text-ink no-underline hover:border-ink-faint";
const sectionTitle = "m-0 font-display text-[2.5rem] font-normal leading-none sm:text-[3.5rem]";

export default function App() {
  return (
    <div className="min-h-screen overflow-hidden bg-bg text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded focus:bg-volt focus:px-4 focus:py-2 focus:text-on-volt"
      >
        Skip to content
      </a>

      <nav className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-6 py-[26px] sm:px-8">
        <a href="/" className="font-display text-2xl uppercase text-volt no-underline">
          {BRAND}
        </a>
        <div className="flex flex-wrap items-center gap-[26px] font-mono text-[13px] uppercase">
          <a href="#events" className="hidden text-ink-label no-underline hover:text-ink sm:inline">Events</a>
          <a href="#leaderboard" className="hidden text-ink-label no-underline hover:text-ink sm:inline">Leaderboard</a>
          <a href="#grades" className="hidden text-ink-label no-underline hover:text-ink sm:inline">Grades</a>
          <AccountLink />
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

        <Leaderboard />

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
          <div className="font-display text-xl uppercase text-volt">{BRAND}</div>
          <div className="flex flex-wrap gap-[22px] uppercase">
            <a href="#events" className="text-ink-label no-underline hover:text-ink">Events</a>
            <a href="#leaderboard" className="text-ink-label no-underline hover:text-ink">Leaderboard</a>
            <a href="#grades" className="text-ink-label no-underline hover:text-ink">Grades</a>
          </div>
          <div>© 2026 {BRAND} · Chennai</div>
        </div>
      </footer>
    </div>
  );
}
