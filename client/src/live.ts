// Live board helpers shared by the public page and the organiser's court controls.
import type { LiveMatch } from "./api.ts";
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
