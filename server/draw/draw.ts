// Draw generation: seeded groups of 3–4, round robin, standings, then Main and Plate knockouts.
// Pure functions: no database access.

export type SeedTeam = { id: string; seed: number | null; rating: number | null; createdAt: number };

/** Organiser seeds first (1, 2, ...), then by team rating (high first), then by entry time. */
export function seedOrder<T extends SeedTeam>(teams: T[]): T[] {
  return [...teams].sort((a, b) => {
    if (a.seed != null || b.seed != null) {
      if (a.seed == null) return 1;
      if (b.seed == null) return -1;
      if (a.seed !== b.seed) return a.seed - b.seed;
    }
    const ra = a.rating ?? -Infinity;
    const rb = b.rating ?? -Infinity;
    if (ra !== rb) return rb - ra;
    return a.createdAt - b.createdAt;
  });
}

/** Group sizes for n teams: groups of 3 or 4 (bigger first); 5 teams play one group of 5. */
export function groupSizes(n: number): number[] {
  if (n < 2) return [];
  if (n <= 5) return [n];
  const g = Math.ceil(n / 4);
  const sizes = Array.from({ length: g }, (_, i) => Math.floor(n / g) + (i < n % g ? 1 : 0));
  return sizes;
}

export const GROUP_LABELS = "ABCDEFGHIJKLMNOP";

/** Snake seeding: seed 1 to group A, 2 to B, ..., then back. Strongest seeds are spread across groups. */
export function makeGroups<T>(ordered: T[]): T[][] {
  const sizes = groupSizes(ordered.length);
  const groups: T[][] = sizes.map(() => []);
  let i = 0;
  for (let row = 0; i < ordered.length; row++) {
    const idx = Array.from({ length: sizes.length }, (_, k) => k);
    if (row % 2) idx.reverse();
    for (const k of idx) {
      if (groups[k]!.length < sizes[k]! && i < ordered.length) groups[k]!.push(ordered[i++]!);
    }
  }
  return groups;
}

export type Pairing = { round: number; position: number; team1: string; team2: string };

/** Round robin by the circle method; every team plays every other once. */
export function roundRobin(teamIds: string[]): Pairing[] {
  const ids: (string | null)[] = [...teamIds];
  if (ids.length % 2) ids.push(null);
  const n = ids.length;
  const out: Pairing[] = [];
  for (let r = 0; r < n - 1; r++) {
    let pos = 1;
    for (let i = 0; i < n / 2; i++) {
      const a = ids[i];
      const b = ids[n - 1 - i];
      if (a && b) out.push({ round: r + 1, position: pos++, team1: r % 2 ? b : a, team2: r % 2 ? a : b });
    }
    ids.splice(1, 0, ids.pop()!); // rotate all but the first
  }
  return out;
}

export type GameScore = [number, number];
export type DecidedMatch = { team1: string; team2: string; games: GameScore[]; outcome: string; winner: string };
export type StandingRow = {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  gamesFor: number;
  gamesAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
};

/**
 * Group table. Order: matches won, then game difference, then point difference, then head-to-head,
 * then seed order (the order teamIds are given in).
 */
export function standings(teamIds: string[], matches: DecidedMatch[]): StandingRow[] {
  const rows = new Map<string, StandingRow>(
    teamIds.map((id) => [id, { teamId: id, played: 0, won: 0, lost: 0, gamesFor: 0, gamesAgainst: 0, pointsFor: 0, pointsAgainst: 0 }]),
  );
  for (const m of matches) {
    const a = rows.get(m.team1);
    const b = rows.get(m.team2);
    if (!a || !b) continue;
    a.played++;
    b.played++;
    const aWon = m.winner === m.team1;
    (aWon ? a : b).won++;
    (aWon ? b : a).lost++;
    for (const [pa, pb] of m.games) {
      a.pointsFor += pa;
      a.pointsAgainst += pb;
      b.pointsFor += pb;
      b.pointsAgainst += pa;
      if (pa > pb) {
        a.gamesFor++;
        b.gamesAgainst++;
      } else if (pb > pa) {
        b.gamesFor++;
        a.gamesAgainst++;
      }
    }
  }
  const beat = (x: string, y: string) => matches.some((m) => m.winner === x && (m.team1 === y || m.team2 === y));
  const order = new Map(teamIds.map((id, i) => [id, i]));
  return [...rows.values()].sort(
    (x, y) =>
      y.won - x.won ||
      y.gamesFor - y.gamesAgainst - (x.gamesFor - x.gamesAgainst) ||
      y.pointsFor - y.pointsAgainst - (x.pointsFor - x.pointsAgainst) ||
      (beat(x.teamId, y.teamId) ? -1 : beat(y.teamId, x.teamId) ? 1 : 0) ||
      order.get(x.teamId)! - order.get(y.teamId)!,
  );
}

/** Seed numbers in bracket slot order, e.g. 8 -> [1, 8, 4, 5, 2, 7, 3, 6]. Top seeds meet last. */
export function bracketOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

/**
 * Knockout seeding from group finishing positions.
 * Main: group winners (seeds 1..g, in group order), then runners-up placed so a winner never meets
 * their own group's runner-up in the first round. Plate: everyone else, 3rd places before 4th.
 */
export function mainAndPlate(groupTables: string[][]): { main: string[]; plate: string[] } {
  const g = groupTables.length;
  const winners = groupTables.map((t) => t[0]).filter((x): x is string => !!x);
  const main = [...winners];
  if (g === 1) {
    if (groupTables[0]![1]) main.push(groupTables[0]![1]);
  } else {
    // Seed 2g+1-i (opponent of winner i) is the runner-up of the next group.
    const runners: string[] = new Array(g);
    // runners[k] is seed g+1+k, so seed 2g+1-i sits at index g-i.
    for (let i = 1; i <= g; i++) runners[g - i] = groupTables[i % g]![1]!;
    main.push(...runners.filter(Boolean));
  }
  const plate: string[] = [];
  for (let place = 2; ; place++) {
    const row = groupTables.map((t) => t[place]).filter((x): x is string => !!x);
    if (!row.length) break;
    plate.push(...row);
  }
  return { main, plate };
}

export type BracketMatch = { round: number; position: number; team1: string | null; team2: string | null };

/**
 * Single-elimination bracket for seeded teams (best first). Byes go to the top seeds and are not
 * played: those teams start in round 2. Returns every match of every round; later rounds start empty.
 */
export function knockout(seeded: string[]): { rounds: number; matches: BracketMatch[] } {
  if (seeded.length < 2) return { rounds: 0, matches: [] };
  let size = 2;
  while (size < seeded.length) size *= 2;
  const rounds = Math.log2(size);
  const slots = bracketOrder(size).map((s) => seeded[s - 1] ?? null);
  const matches: BracketMatch[] = [];
  for (let r = 1; r <= rounds; r++) {
    for (let p = 1; p <= size / 2 ** r; p++) matches.push({ round: r, position: p, team1: null, team2: null });
  }
  const at = (r: number, p: number) => matches.find((m) => m.round === r && m.position === p)!;
  for (let p = 1; p <= size / 2; p++) {
    const a = slots[2 * p - 2]!;
    const b = slots[2 * p - 1]!;
    if (a && b) Object.assign(at(1, p), { team1: a, team2: b });
    else if (rounds > 1) {
      const next = at(2, Math.ceil(p / 2));
      next[p % 2 ? "team1" : "team2"] = a ?? b;
    }
  }
  // Round-1 matches with a bye are not played.
  return { rounds, matches: matches.filter((m) => m.round > 1 || (m.team1 && m.team2)) };
}

/** Where the winner of (round, position) goes next. */
export function nextSlot(round: number, position: number) {
  return { round: round + 1, position: Math.ceil(position / 2), slot: position % 2 ? ("team1" as const) : ("team2" as const) };
}

/** Validates game scores and works out the winner (1 or 2) of a completed match. */
export function winnerFromGames(games: GameScore[]): 1 | 2 | null {
  let a = 0;
  let b = 0;
  for (const [x, y] of games) {
    if (x > y) a++;
    else if (y > x) b++;
  }
  return a > b ? 1 : b > a ? 2 : null;
}
