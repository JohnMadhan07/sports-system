import type { Grade, RatingKind } from "../../shared/rating.ts";
import { beginPending, markTriggerBusy } from "./pending.ts";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

type ApiInit = {
  method?: string;
  body?: unknown;
  /** Page-level load: show the full-screen loader. Otherwise the pressed button shows a small one. */
  page?: boolean;
  /** No loader at all: the caller draws its own loading state (e.g. a skeleton). */
  quiet?: boolean;
};

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const end = init.page ? beginPending() : init.quiet ? () => {} : markTriggerBusy();
  try {
    return await request<T>(path, init);
  } finally {
    end();
  }
}

async function request<T>(path: string, init: ApiInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: init.body === undefined ? undefined : { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Something went wrong", data.code);
  return data as T;
}

export type PlayerRating = {
  kind: RatingKind;
  rating: number;
  rd: number;
  grade: Grade;
  peakGrade: Grade;
  eventsPlayed: number;
  provisional: boolean;
  /** Change at the player's latest rated event (null before any). */
  lastChange: number | null;
};

export type PlayerMatch = {
  matchId: string;
  kind: RatingKind;
  event: { name: string; slug: string; date: string };
  category: string;
  stage: "group" | "main" | "plate";
  round: number;
  groupLabel: string | null;
  partner: { id: string; name: string };
  opponents: { id: string; name: string }[];
  games: [number, number][];
  outcome: "completed" | "retired" | "walkover";
  won: boolean;
  delta: number;
};

export type Me = {
  id: string;
  phone: string;
  name: string | null;
  gender: "male" | "female" | null;
  photoUrl: string | null;
  isAdmin: boolean;
  onboarding: Record<string, string> | null;
  onboarded: boolean;
  ratings: PlayerRating[];
  /** Events this player keeps the score for (assigned by the organiser). */
  scoring: ScoringEvent[];
};

export type ScoringEvent = { slug: string; name: string; status: string; startsOn: string | null };

export type Scorer = { phone: string; playerId: string | null; name: string | null; addedAt: string };

export type PublicPlayer = {
  id: string;
  name: string;
  gender: "male" | "female";
  photoUrl: string | null;
  joinedAt: string;
  ratings: PlayerRating[];
};

export type Category = { id: string; kind: RatingKind; name: string; maxGrade: Grade | null; gender: "male" | "female" | null; scoring: ScoringFormat; entries: number };

export type EventSummary = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  startsOn: string | null;
  venue: string | null;
  feeRupees: number;
  teamCap: number;
  courts: number;
  /** First match time on the event day, "HH:MM" (venue time). */
  startTime: string | null;
  status: "draft" | "open" | "closed" | "in_progress" | "completed" | "rated";
  entries: number;
  spotsLeft: number;
  registrationOpen: boolean;
  categories?: Category[];
};

export type Team = {
  id: string;
  categoryId: string | null;
  status: "pending_payment" | "confirmed" | "withdrawn" | "removed";
  paymentStatus?: "unpaid" | "paid" | "refunded" | "waived";
  seed: number | null;
  enteredAt: string;
  players: { id: string; name: string; rating: number | null; phone?: string }[];
  teamRating: number | null;
  teamGrade: Grade | null;
};

export type EventDetail = EventSummary & { categories: Category[]; teams: Team[]; myTeams: Team[] };
export type AdminEventDetail = EventSummary & { categories: Category[]; teams: Team[] };

export function formatDate(iso: string | null, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!iso) return "Date to be announced";
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", opts);
}

export const KIND_LABEL = { doubles: "Doubles", mixed: "Mixed doubles" } as const;

/** "Men's doubles", "Women's doubles", "Open doubles" or "Mixed doubles". */
export function categoryType(c: Pick<Category, "kind" | "gender">): string {
  if (c.kind === "mixed") return KIND_LABEL.mixed;
  return c.gender === "male" ? "Men's doubles" : c.gender === "female" ? "Women's doubles" : "Open doubles";
}

export type HomeEntry = {
  teamId: string;
  status: "pending_payment" | "confirmed";
  paymentStatus: "unpaid" | "paid" | "refunded" | "waived";
  event: { slug: string; name: string; startsOn: string | null; venue: string | null; status: EventSummary["status"] };
  category: string | null;
  kind: RatingKind | null;
  partner: { id: string; name: string };
};

export type HomeData = {
  entries: HomeEntry[];
  ranks: Partial<Record<RatingKind, { rank: number; of: number }>>;
};

import type { GameFormat, GameScore, ScoringFormat } from "../../shared/scoring.ts";

// ---- Live event day ------------------------------------------------------------

export type { GameScore } from "../../shared/scoring.ts";

export type LiveMatch = {
  id: string;
  categoryId: string;
  categoryName: string;
  stage: "group" | "main" | "plate";
  groupLabel: string | null;
  round: number;
  position: number;
  team1Id: string | null;
  team2Id: string | null;
  status: "done" | "live" | "upcoming";
  court: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  liveGames: GameScore[] | null;
  format: GameFormat;
  result: { games: GameScore[]; outcome: "completed" | "retired" | "walkover"; winner: 1 | 2; version: number } | null;
  estimate: { at: string; court: string } | null;
};

export type StandingRow = {
  teamId: string; played: number; won: number; lost: number; gamesFor: number; gamesAgainst: number; pointsFor: number; pointsAgainst: number;
};

export type LiveData = {
  event: { id: string; slug: string; name: string; venue: string | null; startsOn: string | null; startTime: string | null; status: EventSummary["status"]; courts: number };
  matchMinutes: number;
  timedMatches: number;
  teams: Record<string, string>;
  courts: { court: string; live: LiveMatch | null; next: LiveMatch[] }[];
  categories: {
    id: string;
    name: string;
    kind: RatingKind;
    scoring: ScoringFormat;
    groups: { label: string; rows: StandingRow[] }[];
    rounds: { main: number; plate: number };
    matches: LiveMatch[];
  }[];
};

export type FeaturedLive = {
  event: { slug: string; name: string };
  match: { id: string; court: string | null; category: string | null; groupLabel: string | null; team1: string; team2: string; games: GameScore[] } | null;
} | null;

/** "10:42 am" in venue time (Chennai). */
export function venueTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}
