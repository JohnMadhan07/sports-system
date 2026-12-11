// Live board helpers shared by the public page and the organiser's court controls.
import type { GameScore, LiveMatch } from "./api.ts";
import { roundName } from "./Draw.tsx";

export const matchTag = (m: LiveMatch, rounds?: { main: number; plate: number }) =>
  m.stage === "group"
    ? `Group ${m.groupLabel}`
    : `${m.stage === "main" ? "Main" : "Plate"} · ${rounds ? roundName(m.round, rounds[m.stage]) : `Round ${m.round}`}`;

/** Done first (in the order they finished), then live, then upcoming by estimated start. */
export function timeline(ms: LiveMatch[]) {
  const rank = { done: 0, live: 1, upcoming: 2 } as const;
  const key = (m: LiveMatch) =>
    m.status === "done" ? (m.finishedAt ? Date.parse(m.finishedAt) : 0) : m.status === "live" ? Date.parse(m.startedAt!) : m.estimate ? Date.parse(m.estimate.at) : Infinity;
  return [...ms].sort((a, b) => rank[a.status] - rank[b.status] || key(a) - key(b) || a.round - b.round || a.position - b.position);
}

/** A game is over at 21 with a 2-point lead, or at 30. */
export function gameOver([a, b]: GameScore) {
  return Math.max(a, b) === 30 || (Math.max(a, b) >= 21 && Math.abs(a - b) >= 2);
}

/** 1 or 2 once a team has won two finished games (best of three). */
export function matchWinner(games: GameScore[]): 1 | 2 | null {
  const done = games.filter(gameOver);
  const w1 = done.filter(([a, b]) => a > b).length;
  const w2 = done.length - w1;
  return w1 >= 2 ? 1 : w2 >= 2 ? 2 : null;
}
