// Integration test: needs a migrated Postgres in TEST_DATABASE_URL. Skipped otherwise.
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;

test("auth and onboarding flow", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  process.env.DATABASE_URL = url;
  process.env.ADMIN_PHONES = "9000000001";
  const { app } = await import("./app.js");
  const { getPool } = await import("./db.js");
  await getPool().query("truncate players, otp_codes cascade");
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  t.after(async () => {
    server.close();
    await getPool().end();
  });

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

  assert.equal((await call("/me")).status, 401);
  assert.equal((await call("/auth/otp/request", { body: { phone: "123" } })).status, 400);

  const otp = await call("/auth/otp/request", { body: { phone: "90000 00001" } });
  assert.equal(otp.status, 200);
  assert.equal(otp.body.phone, "+919000000001");
  assert.match(otp.body.testCode, /^\d{6}$/);

  assert.equal((await call("/auth/otp/request", { body: { phone: "9000000001" } })).status, 429, "resend cooldown");
  const wrong = otp.body.testCode === "000000" ? "111111" : "000000";
  assert.equal((await call("/auth/otp/verify", { body: { phone: "9000000001", code: wrong } })).body.code, "otp_wrong");

  const v = await call("/auth/otp/verify", { body: { phone: "9000000001", code: otp.body.testCode } });
  assert.equal(v.status, 200);
  assert.equal(v.body.needsOnboarding, true);
  assert.ok(cookie.startsWith("ss_session="));
  assert.equal((await call("/auth/otp/verify", { body: { phone: "9000000001", code: otp.body.testCode } })).status, 400, "code is single use");

  let me = await call("/me");
  assert.equal(me.status, 200);
  assert.equal(me.body.isAdmin, true);
  assert.equal(me.body.onboarded, false);

  const answers = { years: "3to6", highestCategory: "intermediate", bestResult: "semifinal", coaching: "never" };
  assert.equal((await call("/me/onboarding", { method: "PUT", body: { name: "M", gender: "male", answers } })).status, 400);
  const ob = await call("/me/onboarding", { method: "PUT", body: { name: "Madhan K", gender: "male", answers } });
  assert.equal(ob.status, 200);
  assert.deepEqual(
    ob.body.ratings.map((r: any) => [r.kind, r.rating, r.grade, r.provisional]),
    [["doubles", 1625, "C", true], ["mixed", 1625, "C", true]],
  );

  me = await call("/me");
  assert.equal(me.body.name, "Madhan K");
  const pub = await call(`/players/${me.body.id}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.phone, undefined, "phone is private");
  assert.equal(pub.body.ratings[0].peakGrade, "C");

  const list = await call("/admin/players");
  assert.equal(list.status, 200, "admin can list players");
  const row = list.body.find((p: any) => p.id === me.body.id);
  assert.equal(row.name, "Madhan K");
  assert.equal(row.phone, me.body.phone);
  assert.equal(row.onboarded, true);
  assert.deepEqual(row.ratings.map((r: any) => [r.kind, r.rating, r.grade]), [["doubles", 1625, "C"], ["mixed", 1625, "C"]]);

  const rebuild = await call("/admin/ratings/rebuild", { body: {} });
  assert.equal(rebuild.status, 200, "admin can replay ratings");
  assert.equal(rebuild.body.events, 0);

  await call("/auth/logout", { body: {} });
  assert.equal((await call("/admin/ratings/rebuild", { body: {} })).status, 401);
  assert.equal((await call("/admin/players")).status, 401);
  assert.equal((await call("/me")).status, 401);
});

