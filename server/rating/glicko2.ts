// Glicko-2 (Glickman, "Example of the Glicko-2 system", 2022 revision), on the familiar
// thousands scale. Pure functions: no database access.

export const SCALE = 173.7178;
export const BASE = 1500;

export type Glicko = { rating: number; rd: number; vol: number };

export type GlickoGame = {
  /** Rating used for "our side" when computing the expected score (team average in doubles). */
  ownRating: number;
  oppRating: number;
  oppRd: number;
  /** Actual score in [0, 1], given the expected score E (lets callers clamp around E). */
  score: (expected: number) => number;
};

export type GlickoParams = {
  /** System constant: how much volatility can change. 0.3–1.2; smaller is steadier. */
  tau: number;
  /** RD never exceeds this (the starting RD of an unknown player). */
  maxRd: number;
  /** RD never drops below this, so established ratings still move a little. */
  minRd: number;
};

export const DEFAULT_GLICKO: GlickoParams = { tau: 0.5, maxRd: 350, minRd: 30 };

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const expected = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));

/** RD growth for a period with no games (Step 6 applied alone). */
export function inflateRd(p: Glicko, periods: number, params: GlickoParams = DEFAULT_GLICKO): Glicko {
  if (periods <= 0) return p;
  const phi = p.rd / SCALE;
  const rd = Math.sqrt(phi * phi + periods * p.vol * p.vol) * SCALE;
  return { ...p, rd: Math.min(params.maxRd, rd) };
}

/**
 * One rating period for one player. Returns the new rating and each game's share of the
 * rating change (shares sum exactly to the change, which gives per-match deltas).
 */
export function updatePlayer(
  p: Glicko,
  games: GlickoGame[],
  params: GlickoParams = DEFAULT_GLICKO,
): { next: Glicko; contributions: number[] } {
  if (games.length === 0) return { next: inflateRd(p, 1, params), contributions: [] };

  const mu = (p.rating - BASE) / SCALE;
  const phi = p.rd / SCALE;
  const sigma = p.vol;

  const terms = games.map((gm) => {
    const muOwn = (gm.ownRating - BASE) / SCALE;
    const muJ = (gm.oppRating - BASE) / SCALE;
    const gJ = g(gm.oppRd / SCALE);
    const e = expected(muOwn, muJ, gm.oppRd / SCALE);
    const s = Math.min(1, Math.max(0, gm.score(e)));
    return { gJ, e, s };
  });

  const v = 1 / terms.reduce((acc, t) => acc + t.gJ * t.gJ * t.e * (1 - t.e), 0);
  const sum = terms.reduce((acc, t) => acc + t.gJ * (t.s - t.e), 0);
  const delta = v * sum;

  // Step 5: new volatility (Illinois algorithm).
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d = phi * phi + v + ex;
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * d * d) - (x - a) / (params.tau * params.tau);
  };
  const EPS = 0.000001;
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) {
    B = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    while (f(a - k * params.tau) < 0) k++;
    B = a - k * params.tau;
  }
  let fA = f(A);
  let fB = f(B);
  while (Math.abs(B - A) > EPS) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }
  const sigmaNew = Math.exp(A / 2);

  const phiStar = Math.sqrt(phi * phi + sigmaNew * sigmaNew);
  let phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  phiNew = Math.min(params.maxRd / SCALE, Math.max(params.minRd / SCALE, phiNew));
  const contributions = terms.map((t) => phiNew * phiNew * t.gJ * (t.s - t.e) * SCALE);
  const muNew = mu + phiNew * phiNew * sum;

  return {
    next: { rating: muNew * SCALE + BASE, rd: phiNew * SCALE, vol: sigmaNew },
    contributions,
  };
}
