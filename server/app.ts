import express from "express";
import { getPool } from "./db.js";

export const app = express();

app.use(express.json());

app.get("/api/health", async (_req, res) => {
  try {
    const { rows } = await getPool().query<{ now: Date }>("select now()");
    res.json({ ok: true, db: "connected", time: rows[0]?.now });
  } catch (err) {
    res.status(503).json({
      ok: false,
      db: "unavailable",
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});
