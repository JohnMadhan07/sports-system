import type { NextFunction, Request, Response } from "express";
import { z } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

// Friendly names for request fields in validation errors shown to people.
const FIELD_NAMES: Record<string, string> = {
  slug: "Link name",
  name: "Name",
  startsOn: "Date",
  feeRupees: "Fee",
  teamCap: "Team cap",
  partnerPhone: "Partner's number",
  maxGrade: "Grade limit",
  courts: "Courts",
  startTime: "First match time",
};

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue?.path.join(".") ?? "";
    const name = FIELD_NAMES[field] ?? field;
    throw new HttpError(400, issue ? `${name ? `${name}: ` : ""}${issue.message}` : "Invalid request", "invalid");
  }
  return result.data;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header?.split(";") ?? []) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
