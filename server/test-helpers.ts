// Shared helpers for API integration tests (need TEST_DATABASE_URL).
import type { AddressInfo } from "node:net";

export async function startApi() {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { app } = await import("./app.js");
  const { getPool } = await import("./db.js");
  const pool = getPool();
  await pool.query("truncate players, events, otp_codes cascade");
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`;

  const client = () => {
    let cookie = "";
    const call = async (path: string, init: { method?: string; body?: unknown } = {}) => {
      const res = await fetch(base + path, {
        method: init.method ?? (init.body ? "POST" : "GET"),
        headers: { "content-type": "application/json", cookie },
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const setCookie = res.headers.get("set-cookie");
      if (setCookie) cookie = setCookie.split(";")[0]!;
      return { status: res.status, body: (await res.json()) as any };
    };
    const signIn = async (phone: string, profile?: { name: string; gender: "male" | "female"; answers?: Record<string, string> }) => {
      const otp = await call("/auth/otp/request", { body: { phone } });
      if (otp.status !== 200) throw new Error(JSON.stringify(otp.body));
      await call("/auth/otp/verify", { body: { phone, code: otp.body.testCode } });
      if (profile) {
        const answers = profile.answers ?? { years: "3to6", highestCategory: "intermediate", bestResult: "none", coaching: "never" };
        const r = await call("/me/onboarding", { method: "PUT", body: { name: profile.name, gender: profile.gender, answers } });
        if (r.status !== 200) throw new Error(JSON.stringify(r.body));
      }
      return (await call("/me")).body;
    };
    return { call, signIn };
  };

  const stop = async () => {
    server.close();
    await pool.end();
  };
  return { pool, client, stop };
}
