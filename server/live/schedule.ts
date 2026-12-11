// Event-day projection: which match goes on which court next, and roughly when.
// Pure functions: no database access. Times are epoch milliseconds.

const MIN = 60_000;

/** Typical doubles match (best of 3 to 21) before any match today has been timed. */
export const DEFAULT_MATCH_MINUTES = 22;
/** Court turnaround between matches: walk-off, warm-up, toss. */
export const CHANGEOVER_MINUTES = 3;
/** A live match running past its expected length is assumed to need at least this much more. */
const OVERRUN_MINUTES = 3;
/** How many of the latest timed matches the average uses. */
const RECENT = 12;
/** Weight of the default in the average: with few timed matches it leans on the default. */
const PRIOR_WEIGHT = 2;

/**
 * Average match length in minutes from today's timed matches (latest first or any order),
 * blended with the default so two or three odd matches don't swing every estimate.
 * Durations outside 5–90 minutes are ignored (forgotten taps, not real matches).
 */
export function averageMatchMinutes(durationsMs: { finishedAt: number; ms: number }[]) {
  const usable = durationsMs
    .filter((d) => d.ms >= 5 * MIN && d.ms <= 90 * MIN)
    .sort((a, b) => b.finishedAt - a.finishedAt)
    .slice(0, RECENT);
  const sum = usable.reduce((s, d) => s + d.ms / MIN, 0);
  const minutes = (DEFAULT_MATCH_MINUTES * PRIOR_WEIGHT + sum) / (PRIOR_WEIGHT + usable.length);
  return { minutes: Math.round(minutes * 10) / 10, timed: usable.length };
}

export type PlanMatch = {
  id: string;
  team1: string | null;
  team2: string | null;
  /** Court it is on (live) or was played on. */
  court: string | null;
  startedAt: number | null;
  done: boolean;
  /** Play order among waiting matches: lower goes first. */
  order: number;
  /** This match's expected length (its scoring format); defaults to matchMinutes. */
  minutes?: number;
};

export type Slot = { court: string; at: number };

/**
 * Projects every waiting match (both teams known, not started) onto a court and a start time.
 * List scheduling: the court that frees up first takes the earliest match in play order whose
 * teams are both off court by then; if every waiting match has a team still playing, it takes
 * the one that can start soonest. Live matches hold their court and teams until
 * start + match length (or a little past now if they're running long).
 */
export function projectSchedule(opts: {
  matches: PlanMatch[];
  courts: string[];
  now: number;
  matchMinutes: number;
  /** Printed first-match time; nothing is projected before it. */
  dayStart?: number | null;
}): Map<string, Slot> {
  const { matches, courts, now } = opts;
  const out = new Map<string, Slot>();
  if (!courts.length) return out;
  const slotOf = (m: PlanMatch) => ((m.minutes ?? opts.matchMinutes) + CHANGEOVER_MINUTES) * MIN;
  const base = Math.max(now, opts.dayStart ?? now);

  const courtFree = new Map(courts.map((c) => [c, base]));
  const teamFree = new Map<string, number>();
  const busy = (t: string | null) => (t ? (teamFree.get(t) ?? 0) : 0);

  for (const m of matches) {
    if (m.done || m.startedAt == null) continue;
    const end = Math.max(m.startedAt + slotOf(m), now + OVERRUN_MINUTES * MIN);
    if (m.court && courtFree.has(m.court)) courtFree.set(m.court, Math.max(courtFree.get(m.court)!, end));
    for (const t of [m.team1, m.team2]) if (t) teamFree.set(t, Math.max(busy(t), end));
  }

  const waiting = matches
    .filter((m) => !m.done && m.startedAt == null && m.team1 && m.team2)
    .sort((a, b) => a.order - b.order);

  while (waiting.length) {
    let court = courts[0]!;
    for (const c of courts) if (courtFree.get(c)! < courtFree.get(court)!) court = c;
    const free = courtFree.get(court)!;

    let pick = waiting.findIndex((m) => busy(m.team1) <= free && busy(m.team2) <= free);
    if (pick < 0) {
      let best = Infinity;
      waiting.forEach((m, i) => {
        const t = Math.max(busy(m.team1), busy(m.team2));
        if (t < best) {
          best = t;
          pick = i;
        }
      });
    }
    const m = waiting.splice(pick, 1)[0]!;
    const at = Math.max(free, busy(m.team1), busy(m.team2));
    out.set(m.id, { court, at });
    const slotMs = slotOf(m);
    courtFree.set(court, at + slotMs);
    for (const t of [m.team1!, m.team2!]) teamFree.set(t, at + slotMs);
  }
  return out;
}

/** Court labels for an event: 1..n plus any other label a match was put on. */
export function courtLabels(count: number, used: (string | null)[]) {
  const base = Array.from({ length: count }, (_, i) => String(i + 1));
  const extra = [...new Set(used.filter((c): c is string => !!c && !base.includes(c)))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );
  return [...base, ...extra];
}
