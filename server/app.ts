import express from "express";
import { adminRouter } from "./admin.js";
import { authRouter, loadSession } from "./auth.js";
import { getPool } from "./db.js";
import { eventsRouter } from "./events.js";
import { errorHandler } from "./http.js";
import { leaderboardRouter, playerMatchesRoute } from "./leaderboard.js";
import { meRouter, playersRouter } from "./players.js";
import { scoreRouter } from "./scorers.js";

export const app = express();

app.set("trust proxy", true);
app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", async (_req, res) => {
  try {
    const { rows } = await getPool().query<{ now: Date; migrations: number }>(
      "select now(), (select count(*)::int from schema_migrations) as migrations",
    );
    res.json({ ok: true, db: "connected", time: rows[0]?.now, migrations: rows[0]?.migrations });
  } catch (err) {
    res.status(503).json({
      ok: false,
      db: "unavailable",
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.use("/api", loadSession);
app.use("/api/auth", authRouter);
app.use("/api/me", meRouter);
app.use("/api/players", playerMatchesRoute, playersRouter);
app.use("/api/leaderboard", leaderboardRouter);
app.use("/api/events", eventsRouter);
app.use("/api/admin", adminRouter);
app.use("/api/score", scoreRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use(errorHandler);
