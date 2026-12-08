import pg from "pg";

// One pool per process (one per warm serverless instance on Vercel).
// Use Neon's *pooled* connection string so many instances can share connections.
let pool: pg.Pool | undefined;

export function getPool(): pg.Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  pool ??= new pg.Pool({ connectionString, max: 3 });
  return pool;
}
