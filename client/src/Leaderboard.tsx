import { useState } from "react";
import { Link } from "react-router";
import { gradeOf, type Grade, type RatingKind } from "../../shared/rating.ts";
import { useApi } from "./useApi.ts";

type BoardRow = { name: string; rating: number; change: number; played: number };
type Category = RatingKind;

export type LeaderRow = {
  rank: number;
  playerId: string;
  name: string;
  rating: number;
  grade: Grade;
  lastChange: number;
  matches: number;
  eventsPlayed: number;
  provisional: boolean;
};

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

export function Change({ value }: { value: number }) {
  const label = value === 0 ? "±0" : `${value > 0 ? "▲" : "▼"} ${Math.abs(value)}`;
  const tone = value > 0 ? "text-volt" : value < 0 ? "text-ink-soft" : "text-ink-label";
  return (
    <span className={`w-16 text-right font-mono text-xs ${tone}`} aria-label={`Change ${value >= 0 ? "+" : ""}${value}`}>
      {label}
    </span>
  );
}

const GRADES: Grade[] = ["A", "B", "C", "D", "E"];

type Row = { key: string; rank: number; name: string; playerId?: string; rating: number; change: number; matches: number; provisional?: boolean };

const PlayerName = ({ r, className }: { r: Row; className: string }) =>
  r.playerId ? (
    <Link to={`/p/${r.playerId}`} className={`${className} text-ink no-underline hover:text-volt`}>{r.name}</Link>
  ) : (
    <span className={className}>{r.name}</span>
  );

/**
 * Leaderboard by category. Shows real ratings once any player in that category has a rated event;
 * until then (and only on the landing page) a clearly labelled sample.
 */
export function Leaderboard({ limit, full }: { limit: number; full?: boolean }) {
  const [category, setCategory] = useState<Category>("doubles");
  const [grade, setGrade] = useState<Grade | "">("");
  const { data, error } = useApi<LeaderRow[]>(`/leaderboard?kind=${category}&limit=${limit}${grade ? `&grade=${grade}` : ""}`);
  const tabs: { id: Category; label: string }[] = [
    { id: "doubles", label: "Doubles" },
    { id: "mixed", label: "Mixed" },
  ];
  const loading = !data && !error;
  const sample = !full && !grade && !!data && data.length === 0;
  const rows: Row[] = sample
    ? SAMPLE_BOARD[category].map((p, i) => ({ key: p.name, rank: i + 1, name: p.name, rating: p.rating, change: p.change, matches: p.played }))
    : (data ?? []).map((p) => ({ key: p.playerId, rank: p.rank, name: p.name, playerId: p.playerId, rating: p.rating, change: p.lastChange, matches: p.matches, provisional: p.provisional }));
  const podium = full || grade ? [] : rows.slice(0, 3);
  const list = full || grade ? rows : rows.slice(3);
  const Title = full ? "h1" : "h2";

  return (
    <section id="leaderboard" className={`mx-auto max-w-[1320px] scroll-mt-6 ${full ? "" : "px-6 py-20 sm:px-8"}`}>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <Title className="m-0 font-display text-[2.5rem] font-normal leading-none sm:text-[3.5rem]">Leaderboard</Title>
        <div role="tablist" aria-label="Rating category" className="flex gap-1.5 rounded-md border border-line bg-surface p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={category === t.id}
              onClick={() => setCategory(t.id)}
              className={`min-h-11 cursor-pointer rounded border-0 px-[18px] py-2.5 font-mono text-[13px] uppercase ${
                category === t.id ? "bg-volt text-on-volt" : "bg-transparent text-ink-soft hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by grade">
        <span className="mr-1 font-mono text-xs uppercase text-ink-label">Grade</span>
        {(["", ...GRADES] as const).map((g) => (
          <button
            key={g || "all"}
            type="button"
            aria-pressed={grade === g}
            onClick={() => setGrade(g)}
            className={`min-h-9 min-w-11 cursor-pointer rounded border px-3 font-mono text-[13px] ${
              grade === g ? "border-volt bg-volt text-on-volt" : "border-line bg-transparent text-ink-soft hover:border-line-strong"
            }`}
          >
            {g || "All"}
          </button>
        ))}
      </div>
      {podium.length > 0 && (
        <div className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
          {podium.map((p, i) => (
            <div
              key={`${category}${p.key}`}
              className={i === 0 ? "rounded-[14px] border border-volt bg-[#171714] p-6 shadow-glow-card" : "rounded-[14px] border border-line bg-surface p-6"}
            >
              <div className="flex items-start justify-between">
                <div className={`font-display text-5xl leading-none ${i === 0 ? "text-volt text-glow-sm" : "text-ink-faint"}`}>
                  {String(p.rank).padStart(2, "0")}
                </div>
                <Change value={p.change} />
              </div>
              <div className="mt-[22px]">
                <PlayerName r={p} className="text-[1.35rem] font-semibold" />
              </div>
              <div className="mt-1.5 font-mono text-sm text-ink-label">
                {gradeOf(p.rating)} · {p.rating} · {p.matches} matches{p.provisional ? " · provisional" : ""}
              </div>
            </div>
          ))}
        </div>
      )}
      <ol className={`m-0 list-none border-t border-line p-0 ${podium.length ? "mt-4" : "mt-8"}`}>
        {list.map((p) => (
          <li key={`${category}${p.key}`} className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line px-2 py-4 hover:bg-surface-hover">
            <span className="w-10 font-display text-2xl text-ink-faint">{String(p.rank).padStart(2, "0")}</span>
            <PlayerName r={p} className="flex-[1_1_180px] text-lg font-semibold" />
            <span className="font-mono text-sm text-ink-label">
              {p.matches} matches{p.provisional ? " · prov." : ""}
            </span>
            <span className="w-20 font-mono text-sm text-ink">
              {gradeOf(p.rating)} · {p.rating}
            </span>
            <Change value={p.change} />
          </li>
        ))}
      </ol>
      {!loading && rows.length === 0 && (
        <p className="mt-5 text-ink-label">{grade ? `No grade ${grade} players yet.` : "No rated players yet. Ratings appear after the first ranked event."}</p>
      )}
      {sample ? (
        <p className="mt-5 font-mono text-[13px] text-ink-label">
          <span className="mr-2 rounded-[3px] border border-ink-faint px-2 py-1 text-ink-soft">SAMPLE DATA</span>
          Real rankings start after the first ranked event. Only verified results change ratings.
        </p>
      ) : (
        !full && rows.length > 0 && (
          <p className="mt-5 font-mono text-[13px] uppercase">
            <Link to="/leaderboard" className="text-volt">Full leaderboard →</Link>
          </p>
        )
      )}
    </section>
  );
}
