import { Router } from "express";
import { z } from "zod";
import { requireAdmin } from "./auth.js";
import { getPool } from "./db.js";
import { parse } from "./http.js";
import { rebuildRatings, setEventRated, type RebuildSummary } from "./rating/rebuild.js";

export const adminRouter = Router();
adminRouter.use(requireAdmin);

async function inTransaction(fn: (c: import("pg").PoolClient) => Promise<RebuildSummary>) {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}

/** Close the event for rating: marks it rated and replays all ratings. */
adminRouter.post("/events/:id/rate", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  res.json(await inTransaction((c) => setEventRated(c, id, true)));
});

/** Undo rating for an event (e.g. to fix a score), then replay. */
adminRouter.post("/events/:id/unrate", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  res.json(await inTransaction((c) => setEventRated(c, id, false)));
});

/** Replay every rated event from scratch (after a parameter change). */
adminRouter.post("/ratings/rebuild", async (_req, res) => {
  res.json(await inTransaction((c) => rebuildRatings(c)));
});
