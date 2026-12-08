import type { Grade, RatingKind } from "../../shared/rating.ts";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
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
};

export type PublicPlayer = {
  id: string;
  name: string;
  gender: "male" | "female";
  photoUrl: string | null;
  joinedAt: string;
  ratings: PlayerRating[];
};
