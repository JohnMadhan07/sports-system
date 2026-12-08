// Doubles on top of Glicko-2: team strength is the partners' average, each player is updated
// with their own RD, and the result is scored with a score margin. Pure functions.
import { DEFAULT_GLICKO, updatePlayer, type Glicko, type GlickoParams } from "./glicko2.js";

export type GameScore = [number, number]; // [team1 points, team2 points]

export type DoublesMatch = {
  id: string;
  team1: [string, string];
  team2: [string, string];
  games: GameScore[];
  outcome: "completed" | "retired" | "walkover";
  winner: 1 | 2;
};

export type MarginParams = {
  /** Weight of win/loss; the rest is point share. Spec: 60% W/L + 40% point share. */
  winWeight: number;
  /** Point share at or above which the margin part counts fully (lopsided match). */
  fullShare: number;
  /** The winner's score is at least E + edge (and the loser's at most E − edge), so the winner always gains. */
  edge: number;
};

export const DEFAULT_MARGIN: MarginParams = { winWeight: 0.6, fullShare: 0.65, edge: 0.02 };

export type RatingParams = { glicko: GlickoParams; margin: MarginParams };
export const DEFAULT_PARAMS: RatingParams = { glicko: DEFAULT_GLICKO, margin: DEFAULT_MARGIN };

/** Share of points won by team 1 (0.5 when no points were recorded). */
export function pointShare(games: GameScore[]): number {
  let mine = 0;
  let total = 0;
  for (const [a, b] of games) {
    mine += a;
    total += a + b;
  }
  return total > 0 ? mine / total : 0.5;
}

/** Score in [0,1] from one side's view before the "winner always gains" clamp. */
export function marginScore(won: boolean, share: number, m: MarginParams = DEFAULT_MARGIN): number {
  const span = m.fullShare - 0.5;
  const stretched = Math.min(1, Math.max(0, 0.5 + (share - 0.5) * (0.5 / span)));
  return m.winWeight * (won ? 1 : 0) + (1 - m.winWeight) * stretched;
}

export function clampToResult(score: number, expected: number, won: boolean, m: MarginParams = DEFAULT_MARGIN): number {
  return won ? Math.min(1, Math.max(score, expected + m.edge)) : Math.max(0, Math.min(score, expected - m.edge));
}

const avg = (a: number, b: number) => (a + b) / 2;
const teamRd = (a: number, b: number) => Math.sqrt((a * a + b * b) / 2);

export type BatchResult = {
  next: Map<string, Glicko>;
  /** Per player per match rating change; sums to the player's change for the event. */
  deltas: { matchId: string; playerId: string; delta: number }[];
};

/**
 * Rates one event (one rating period). `ratings` holds every player's pre-event rating;
 * players not in any rated match are left out of the result. Walkovers are not rated.
 */
export function rateDoublesEvent(
  ratings: Map<string, Glicko>,
  matches: DoublesMatch[],
  params: RatingParams = DEFAULT_PARAMS,
): BatchResult {
  const get = (id: string) => {
    const r = ratings.get(id);
    if (!r) throw new Error(`No rating for player ${id}`);
    return r;
  };

  const byPlayer = new Map<string, { matchId: string; game: Parameters<typeof updatePlayer>[1][number] }[]>();
  for (const m of matches) {
    if (m.outcome === "walkover") continue;
    const share1 = pointShare(m.games);
    const sides = [
      { team: m.team1, opp: m.team2, won: m.winner === 1, share: share1 },
      { team: m.team2, opp: m.team1, won: m.winner === 2, share: 1 - share1 },
    ];
    for (const side of sides) {
      const [a, b] = side.team.map(get) as [Glicko, Glicko];
      const [oa, ob] = side.opp.map(get) as [Glicko, Glicko];
      const raw = marginScore(side.won, side.share, params.margin);
      for (const pid of side.team) {
        const list = byPlayer.get(pid) ?? [];
        list.push({
          matchId: m.id,
          game: {
            ownRating: avg(a.rating, b.rating),
            oppRating: avg(oa.rating, ob.rating),
            oppRd: teamRd(oa.rd, ob.rd),
            score: (e) => clampToResult(raw, e, side.won, params.margin),
          },
        });
        byPlayer.set(pid, list);
      }
    }
  }

  const next = new Map<string, Glicko>();
  const deltas: BatchResult["deltas"] = [];
  for (const [pid, entries] of byPlayer) {
    const { next: r, contributions } = updatePlayer(get(pid), entries.map((e) => e.game), params.glicko);
    next.set(pid, r);
    entries.forEach((e, i) => deltas.push({ matchId: e.matchId, playerId: pid, delta: contributions[i]! }));
  }
  return { next, deltas };
}
