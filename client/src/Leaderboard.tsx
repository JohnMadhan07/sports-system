import { useMemo, useState } from "react";
import { Link } from "react-router";
import { gradeOf, type Grade, type RatingKind } from "../../shared/rating.ts";
import { GradeBadge } from "./GradeBadge.tsx";
import { useApi } from "./useApi.ts";

type BoardRow = { name: string; rating: number; change: number; played: number; won: number };
type Category = RatingKind;

export type LeaderRow = {
  rank: number;
  playerId: string;
  name: string;
  rating: number;
  grade: Grade;
  lastChange: number;
  matches: number;
  wins: number;
  eventsPlayed: number;
  provisional: boolean;
};

// Mock leaderboard shown until real ratings exist. Labelled as sample data on the page.
const SAMPLE_BOARD: Record<Category, BoardRow[]> = {
  doubles: [
    { name: "Karthik Subramanian", rating: 1962, change: 14, played: 18, won: 13 },
    { name: "Arvind Raghavan", rating: 1918, change: 9, played: 15, won: 10 },
    { name: "Vignesh Murugan", rating: 1874, change: -12, played: 21, won: 13 },
    { name: "Pradeep Natarajan", rating: 1821, change: 23, played: 12, won: 7 },
    { name: "Sanjay Krishnan", rating: 1776, change: 0, played: 16, won: 8 },
    { name: "Harish Venkatesan", rating: 1708, change: -19, played: 14, won: 6 },
    { name: "Rahul Iyer", rating: 1684, change: 126, played: 9, won: 4 },
    { name: "Manoj Balaji", rating: 1612, change: 18, played: 11, won: 4 },
  ],
  mixed: [
    { name: "Divya Ramesh", rating: 1931, change: 21, played: 14, won: 10 },
    { name: "Karthik Subramanian", rating: 1887, change: 11, played: 13, won: 8 },
    { name: "Priya Shankar", rating: 1843, change: -16, played: 17, won: 10 },
    { name: "Aishwarya Senthil", rating: 1795, change: 34, played: 10, won: 6 },
    { name: "Naveen Kumar", rating: 1722, change: -27, played: 12, won: 6 },
    { name: "Lakshmi Narayanan", rating: 1659, change: 8, played: 8, won: 3 },
    { name: "Meera Chandrasekar", rating: 1583, change: 142, played: 9, won: 4 },
    { name: "Gokul Prakash", rating: 1514, change: -6, played: 7, won: 3 },
  ],
};

export function Change({ value }: { value: number }) {
  const label = value === 0 ? "±0" : `${value > 0 ? "▲" : "▼"} ${Math.abs(value)}`;
  const tone = value > 0 ? "text-volt" : value < 0 ? "text-ink-soft" : "text-ink-label";
  return (
    <span className={`text-right font-mono text-[11px] ${tone}`} aria-label={`Change ${value >= 0 ? "+" : ""}${value}`}>
      {label}
    </span>
  );
}

const GRADES: Grade[] = ["A", "B", "C", "D", "E"];

type Row = {
  key: string;
  rank: number;
  name: string;
  playerId?: string;
  rating: number;
  change: number;
  matches: number;
  wins: number;
  provisional?: boolean;
};

const fmt = (n: number) => n.toLocaleString("en-IN");
const winPct = (r: Row) => (r.matches ? `${Math.round((r.wins / r.matches) * 100)}%` : "–");
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Column layout shared by the header and every row, so they line up. */
const COLS = "grid grid-cols-[34px_minmax(0,1fr)_66px_44px] items-center gap-x-2 min-[360px]:grid-cols-[44px_minmax(0,1fr)_76px_52px] min-[360px]:gap-x-3 sm:grid-cols-[56px_minmax(0,1fr)_104px_72px_80px] sm:gap-x-4";

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1)
    return (
      <span className="inline-flex size-8 items-center justify-center rounded-full min-[360px]:size-9 bg-volt font-display text-base text-on-volt shadow-glow-sm" aria-label="Rank 1">
        1
      </span>
    );
  if (rank <= 3)
    return (
      <span className="inline-flex size-8 items-center justify-center rounded-full min-[360px]:size-9 border border-volt font-display text-base text-volt" aria-label={`Rank ${rank}`}>
        {rank}
      </span>
    );
  return <span className="inline-flex w-9 justify-center font-mono text-sm text-ink-label">{rank}</span>;
}

function PlayerCell({ r }: { r: Row }) {
  const top = r.rank === 1;
  const name = r.playerId ? (
    <Link to={`/p/${r.playerId}`} className="truncate text-ink no-underline hover:text-volt">
      {r.name}
    </Link>
  ) : (
    <span className="truncate">{r.name}</span>
  );
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden
        className={`hidden size-10 shrink-0 items-center justify-center rounded-full border font-mono text-[13px] sm:inline-flex ${
          top ? "border-volt bg-volt/10 text-volt" : "border-line-strong bg-surface-raised text-ink-soft"
        }`}
      >
        {initials(r.name)}
      </span>
      <span className="hidden sm:inline-flex">
        <GradeBadge grade={gradeOf(r.rating)} size="sm" />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="flex min-w-0 text-[15px] font-semibold sm:text-base">{name}</span>
        <span className="mt-1 flex items-center gap-2 sm:mt-0.5">
          <span className="sm:hidden">
            <GradeBadge grade={gradeOf(r.rating)} size="xs" />
          </span>
          {r.provisional && (
            <span className="font-mono text-[11px] uppercase tracking-wide text-ink-label">
              <span className="sm:hidden">prov.</span>
              <span className="hidden sm:inline">provisional</span>
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-[14px] border border-line bg-surface px-3 py-3 sm:px-5 sm:py-4">
      <div className="truncate font-mono text-[10px] uppercase tracking-wide text-ink-label sm:text-[11px]">{label}</div>
      <div className="mt-1 font-display text-xl leading-none sm:text-3xl">{value}</div>
    </div>
  );
}

/**
 * Leaderboard by category, as a ranked table (Pos, Player, Rating, Win %, Matches).
 * Shows real ratings once any player in that category has a rated event;
 * until then (and only on the landing page) a clearly labelled sample.
 */
export function Leaderboard({ limit, full }: { limit: number; full?: boolean }) {
  const [category, setCategory] = useState<Category>("doubles");
  const [grade, setGrade] = useState<Grade | "">("");
  const [query, setQuery] = useState("");
  const { data, error, fetching } = useApi<LeaderRow[]>(`/leaderboard?kind=${category}&limit=${limit}${grade ? `&grade=${grade}` : ""}`, {
    quiet: true,
  });
  const tabs: { id: Category; label: string }[] = [
    { id: "doubles", label: "Doubles" },
    { id: "mixed", label: "Mixed" },
  ];
  // Skeleton rows on first load and while a tab/grade change refetches.
  const loading = fetching && !error;
  const sample = !full && !grade && !!data && data.length === 0;
  const rows: Row[] = sample
    ? SAMPLE_BOARD[category].map((p, i) => ({ key: p.name, rank: i + 1, name: p.name, rating: p.rating, change: p.change, matches: p.played, wins: p.won }))
    : (data ?? []).map((p) => ({
        key: p.playerId,
        rank: p.rank,
        name: p.name,
        playerId: p.playerId,
        rating: p.rating,
        change: p.lastChange,
        matches: p.matches,
        wins: p.wins ?? 0,
        provisional: p.provisional,
      }));
  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  const stats = useMemo(
    () => ({
      players: rows.length,
      top: rows.length ? Math.max(...rows.map((r) => r.rating)) : 0,
      gradeA: rows.filter((r) => gradeOf(r.rating) === "A").length,
    }),
    [rows],
  );
  const Title = full ? "h1" : "h2";
  const categoryLabel = tabs.find((t) => t.id === category)!.label;

  return (
    <section id="leaderboard" className={`mx-auto max-w-[1100px] scroll-mt-6 ${full ? "" : "px-6 py-20 sm:px-8"}`}>
      {full && (
        <p className="m-0 mb-3 font-mono text-[13px] text-ink-label">
          <span className="text-ink-faint">/</span>leaderboard <span className="text-volt">{categoryLabel.toLowerCase()}</span>
        </p>
      )}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Title className="m-0 font-display text-[2rem] font-normal min-[360px]:text-[2.5rem] leading-none sm:text-[3.5rem]">
            Leaderboard
          </Title>
          <p className="m-0 mt-3 font-mono text-[13px] uppercase tracking-wide text-ink-label">Badminton {categoryLabel} · Chennai</p>
        </div>
        <div role="tablist" aria-label="Rating category" className="flex gap-1.5 rounded-full border border-line bg-surface p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={category === t.id}
              onClick={() => setCategory(t.id)}
              className={`min-h-11 cursor-pointer rounded-full border-0 px-5 py-2.5 font-mono text-[13px] uppercase ${
                category === t.id ? "bg-volt text-on-volt" : "bg-transparent text-ink-soft hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {full && rows.length > 0 && !grade && (
        <div className="mt-8 grid grid-cols-3 gap-3">
          <Stat label="Ranked" value={fmt(stats.players)} />
          <Stat label="Top rating" value={fmt(stats.top)} />
          <Stat label="Grade A" value={fmt(stats.gradeA)} />
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2" role="group" aria-label="Filter by grade">
          <span className="mr-1 font-mono text-xs uppercase text-ink-label">Grade</span>
          {(["", ...GRADES] as const).map((g) => (
            <button
              key={g || "all"}
              type="button"
              aria-pressed={grade === g}
              onClick={() => setGrade(g)}
              className={`min-h-9 min-w-10 cursor-pointer rounded-full border px-2.5 sm:min-w-11 sm:px-3 font-mono text-[13px] ${
                grade === g ? "border-volt bg-volt text-on-volt" : "border-line bg-transparent text-ink-soft hover:border-line-strong"
              }`}
            >
              {g || "All"}
            </button>
          ))}
        </div>
        {full && (
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search players"
            aria-label="Search players"
            className="min-h-10 w-full rounded-full border border-line bg-surface px-4 font-sans text-sm text-ink placeholder:text-ink-faint focus:border-volt focus:outline-none sm:w-64"
          />
        )}
      </div>

      <div className="mt-4 overflow-hidden rounded-[14px] border border-line bg-surface">
        <div className={`${COLS} border-b border-line px-3 py-3 font-mono text-[11px] uppercase tracking-wide text-ink-label sm:px-5`} aria-hidden>
          <span className="text-center">Pos</span>
          <span>Player</span>
          <span className="text-right">Rating</span>
          <span className="text-right">Win %</span>
          <span className="hidden text-right sm:block">Matches</span>
        </div>
        {loading && <SkeletonRows count={Math.min(limit, 8)} />}
        <ol className="m-0 list-none p-0" hidden={loading}>
          {shown.map((r) => (
            <li
              key={`${category}${r.key}`}
              className={`${COLS} border-b border-line px-3 py-3.5 last:border-b-0 hover:bg-surface-hover sm:px-5 ${r.rank === 1 ? "bg-volt/[0.04]" : ""}`}
            >
              <span className="flex justify-center">
                <RankBadge rank={r.rank} />
              </span>
              <PlayerCell r={r} />
              <span className="flex flex-col items-end">
                <span className={`font-mono text-base tabular-nums sm:text-lg ${r.rank === 1 ? "text-volt" : "text-ink"}`}>{fmt(r.rating)}</span>
                {r.change !== 0 && <Change value={r.change} />}
              </span>
              <span className="text-right font-mono text-sm tabular-nums text-ink-soft">{winPct(r)}</span>
              <span className="hidden text-right font-mono text-sm tabular-nums text-ink-soft sm:block">{r.matches}</span>
            </li>
          ))}
        </ol>
        
        {!loading && shown.length === 0 && (
          <p className="m-0 px-5 py-6 text-ink-label">
            {q
              ? `No players match “${query.trim()}”.`
              : grade
                ? `No grade ${grade} players yet.`
                : "No rated players yet. Ratings appear after the first ranked event."}
          </p>
        )}
      </div>

      {sample ? (
        <p className="mt-5 font-mono text-[13px] text-ink-label">
          <span className="mr-2 rounded-[3px] border border-ink-faint px-2 py-1 text-ink-soft">SAMPLE DATA</span>
          Real rankings start after the first ranked event. Only verified results change ratings.
        </p>
      ) : full ? (
        <p className="mt-5 font-mono text-[13px] text-ink-label">Only verified tournament results move the board.</p>
      ) : (
        rows.length > 0 && (
          <p className="mt-5 font-mono text-[13px] uppercase">
            <Link to="/leaderboard" className="text-volt">
              Full leaderboard →
            </Link>
          </p>
        )
      )}
    </section>
  );
}

/** Placeholder rows in the table's shape while the board loads. */
function SkeletonRows({ count }: { count: number }) {
  return (
    <ol className="m-0 list-none p-0" role="status" aria-label="Loading leaderboard">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={`${COLS} border-b border-line px-3 py-3.5 last:border-b-0 sm:px-5`} aria-hidden>
          <span className="flex justify-center">
            <span className="rz-skel size-8 rounded-full" />
          </span>
          <span className="flex min-w-0 items-center gap-3">
            <span className="rz-skel hidden size-10 shrink-0 rounded-full sm:block" />
            <span className="rz-skel hidden size-9 shrink-0 sm:block" style={{ clipPath: "polygon(50% 5%, 89% 28%, 89% 72%, 50% 95%, 11% 72%, 11% 28%)" }} />
            <span className="flex min-w-0 flex-col gap-1.5">
              <span className="rz-skel h-3.5 rounded" style={{ width: `${7 + ((i * 3) % 5)}rem`, maxWidth: "100%" }} />
              <span className="rz-skel h-5 w-5 rounded sm:h-2.5 sm:w-12" />
            </span>
          </span>
          <span className="flex justify-end">
            <span className="rz-skel h-4 w-12 rounded" />
          </span>
          <span className="flex justify-end">
            <span className="rz-skel h-3.5 w-9 rounded" />
          </span>
          <span className="hidden justify-end sm:flex">
            <span className="rz-skel h-3.5 w-6 rounded" />
          </span>
        </li>
      ))}
    </ol>
  );
}
