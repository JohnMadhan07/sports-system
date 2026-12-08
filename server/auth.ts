import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { getPool } from "./db.js";
import { HttpError, parse, parseCookies } from "./http.js";
import { normalizePhone } from "./phone.js";
import { otpTestMode, smsProvider } from "./sms.js";

const COOKIE = "ss_session";
const SESSION_DAYS = 60;
const OTP_TTL_MIN = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_PER_HOUR = 5;
const OTP_RESEND_SECONDS = 30;

export type SessionPlayer = { id: string; phone: string; is_admin: boolean };

declare module "express-serve-static-core" {
  interface Request {
    player?: SessionPlayer;
  }
}

function otpHash(phone: string, code: string) {
  return createHmac("sha256", process.env.OTP_SECRET ?? "dev-otp-secret").update(`${phone}:${code}`).digest("hex");
}
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

function adminPhones(): Set<string> {
  return new Set(
    (process.env.ADMIN_PHONES ?? "")
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean)
      .map(normalizePhone),
  );
}

/** Attaches req.player when a valid session cookie is present. Never rejects. */
export async function loadSession(req: Request, _res: Response, next: NextFunction) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) {
    const { rows } = await getPool().query<SessionPlayer>(
      `update sessions s set last_seen_at = now()
         from players p
        where s.token_hash = $1 and s.expires_at > now() and p.id = s.player_id
        returning p.id, p.phone, p.is_admin`,
      [tokenHash(token)],
    );
    req.player = rows[0];
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.player) throw new HttpError(401, "Sign in first", "unauthenticated");
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.player) throw new HttpError(401, "Sign in first", "unauthenticated");
  if (!req.player.is_admin) throw new HttpError(403, "Organisers only", "forbidden");
  next();
}

export const authRouter = Router();

authRouter.post("/otp/request", async (req, res) => {
  const { phone: rawPhone } = parse(z.object({ phone: z.string().max(20) }), req.body);
  const phone = normalizePhone(rawPhone);
  const pool = getPool();

  const { rows } = await pool.query<{ last_hour: number; last_at: Date | null }>(
    `select count(*)::int as last_hour, max(created_at) as last_at
       from otp_codes where phone = $1 and created_at > now() - interval '1 hour'`,
    [phone],
  );
  const recent = rows[0]!;
  if (recent.last_hour >= OTP_MAX_PER_HOUR) {
    throw new HttpError(429, "Too many codes requested. Try again in an hour.", "rate_limited");
  }
  if (recent.last_at && Date.now() - recent.last_at.getTime() < OTP_RESEND_SECONDS * 1000) {
    throw new HttpError(429, `Wait ${OTP_RESEND_SECONDS} seconds before asking for another code.`, "rate_limited");
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await pool.query(
    `insert into otp_codes (phone, code_hash, expires_at) values ($1, $2, now() + make_interval(mins => $3))`,
    [phone, otpHash(phone, code), OTP_TTL_MIN],
  );
  await smsProvider().sendOtp(phone, code);

  res.json({ phone, expiresInMinutes: OTP_TTL_MIN, ...(otpTestMode() ? { testCode: code } : {}) });
});

authRouter.post("/otp/verify", async (req, res) => {
  const body = parse(z.object({ phone: z.string().max(20), code: z.string().regex(/^\d{6}$/, "6 digits") }), req.body);
  const phone = normalizePhone(body.phone);
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<{ id: string; code_hash: string; attempts: number }>(
      `select id, code_hash, attempts from otp_codes
        where phone = $1 and consumed_at is null and expires_at > now()
        order by created_at desc limit 1 for update`,
      [phone],
    );
    const otp = rows[0];
    if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) {
      await client.query("commit");
      throw new HttpError(400, "That code has expired. Ask for a new one.", "otp_expired");
    }
    const ok = timingSafeEqual(Buffer.from(otp.code_hash), Buffer.from(otpHash(phone, body.code)));
    if (!ok) {
      await client.query("update otp_codes set attempts = attempts + 1 where id = $1", [otp.id]);
      await client.query("commit");
      throw new HttpError(400, "That code is wrong. Check it and try again.", "otp_wrong");
    }
    await client.query("update otp_codes set consumed_at = now() where id = $1", [otp.id]);

    const isAdmin = adminPhones().has(phone);
    const player = await client.query<{ id: string; onboarded_at: Date | null; inserted: boolean }>(
      `insert into players (phone, is_admin) values ($1, $2)
       on conflict (phone) do update set is_admin = players.is_admin or excluded.is_admin, updated_at = now()
       returning id, onboarded_at, (xmax = 0) as inserted`,
      [phone, isAdmin],
    );
    const token = randomBytes(32).toString("base64url");
    await client.query(
      `insert into sessions (token_hash, player_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
      [tokenHash(token), player.rows[0]!.id, SESSION_DAYS],
    );
    await client.query("commit");

    res.cookie(COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" || !!process.env.VERCEL,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DAYS * 24 * 3600 * 1000,
    });
    res.json({ playerId: player.rows[0]!.id, needsOnboarding: !player.rows[0]!.onboarded_at });
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
});

authRouter.post("/logout", async (req, res) => {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) await getPool().query("delete from sessions where token_hash = $1", [tokenHash(token)]);
  res.clearCookie(COOKIE, { path: "/" });
  res.json({ ok: true });
});
