// Scoring formats: points per game, deuce (win by 2 up to a cap) and games per match.
// Set per category, separately for the group stage and the knockouts. No imports, so the
// API and the client can both use it.

export type GameScore = [number, number];
export type GameFormat = { points: 11 | 15 | 21; deuce: boolean; games: 1 | 3 };
export type ScoringFormat = { group: GameFormat; knockout: GameFormat };
export type Stage = "group" | "main" | "plate";

export const DEFAULT_GAME: GameFormat = { points: 21, deuce: true, games: 3 };
export const DEFAULT_SCORING: ScoringFormat = { group: DEFAULT_GAME, knockout: DEFAULT_GAME };
export const POINT_OPTIONS = [21, 15, 11] as const;

/** With deuce a game is won by 2 clear points, up to this score (sudden point at cap-1 all). */
export const DEUCE_CAP: Record<GameFormat["points"], number> = { 11: 15, 15: 21, 21: 30 };

export function formatFor(scoring: ScoringFormat, stage: Stage): GameFormat {
  return stage === "group" ? scoring.group : scoring.knockout;
}

/** Highest score a game can reach. */
export function gameCap(f: GameFormat) {
  return f.deuce ? DEUCE_CAP[f.points] : f.points;
}

/** Games a team must win: 1 of 1, or 2 of 3. */
export function gamesToWin(f: GameFormat) {
  return f.games === 1 ? 1 : 2;
}

/** "Best of 3 · 21 points, deuce to 30" / "1 game · 15 points, no deuce". */
export function describeFormat(f: GameFormat) {
  return `${f.games === 1 ? "1 game" : "Best of 3"} · ${f.points} points, ${f.deuce ? `deuce to ${DEUCE_CAP[f.points]}` : "no deuce"}`;
}

/** True once the running score is a finished game. */
export function gameOver([a, b]: GameScore, f: GameFormat) {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (!f.deuce) return hi >= f.points;
  return hi >= gameCap(f) || (hi >= f.points && hi - lo >= 2);
}

/** A finished game's score is possible under the format (e.g. 21-19, 23-21, 30-29; not 21-20 or 25-20). */
export function validGame([a, b]: GameScore, f: GameFormat) {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (a === b) return false;
  if (!f.deuce) return hi === f.points && lo < f.points;
  const cap = gameCap(f);
  if (hi === f.points) return lo <= f.points - 2;
  if (hi > f.points && hi < cap) return hi - lo === 2;
  if (hi === cap) return lo === cap - 1 || lo === cap - 2;
  return false;
}

/** 1 or 2 once a team has won enough finished games. */
export function matchWinner(games: GameScore[], f: GameFormat): 1 | 2 | null {
  const done = games.filter((g) => gameOver(g, f));
  const w1 = done.filter(([a, b]) => a > b).length;
  const need = gamesToWin(f);
  return w1 >= need ? 1 : done.length - w1 >= need ? 2 : null;
}

/** Why a completed match's scores don't fit the format, or null if they do. */
export function scoreError(games: GameScore[], f: GameFormat): string | null {
  if (!games.length) return "enter the game scores";
  if (games.length > f.games) return `this match is ${f.games === 1 ? "1 game" : "best of 3"}, so it can't have ${games.length} games`;
  const need = gamesToWin(f);
  const won = [0, 0];
  for (const [i, g] of games.entries()) {
    if (!validGame(g, f)) return `game ${i + 1} (${g[0]}-${g[1]}) isn't a finished score for ${f.points} points, ${f.deuce ? `deuce to ${gameCap(f)}` : "no deuce"}`;
    if (won[0] === need || won[1] === need) return `the match was already won before game ${i + 1}`;
    won[g[0] > g[1] ? 0 : 1]!++;
  }
  if (won[0] < need && won[1] < need) return `the match isn't finished: a team needs ${need} game${need > 1 ? "s" : ""}`;
  return null;
}

/** Rough match length in minutes: about 9 minutes per game to 21, ~2.4 games in a best of 3. */
export function expectedMinutes(f: GameFormat) {
  const games = f.games === 1 ? 1 : 2.4;
  return Math.round(((9.2 * f.points) / 21) * games * 10) / 10;
}

/** Fills in missing or bad fields from stored JSON. */
export function normalizeScoring(raw: unknown): ScoringFormat {
  const game = (g: any): GameFormat => ({
    points: [11, 15, 21].includes(g?.points) ? g.points : DEFAULT_GAME.points,
    deuce: typeof g?.deuce === "boolean" ? g.deuce : DEFAULT_GAME.deuce,
    games: g?.games === 1 ? 1 : 3,
  });
  const r = (raw ?? {}) as any;
  return { group: game(r.group), knockout: game(r.knockout) };
}
