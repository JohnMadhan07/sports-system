// Applies server/migrations/*.sql in name order, once each, inside a transaction.
// Usage: npm run migrate (needs DATABASE_URL; use Neon's direct, non-pooled URL if pooled fails).
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const dir = new URL("./migrations/", import.meta.url);
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not set");

const client = new pg.Client({ connectionString });
await client.connect();
try {
  await client.query(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const { rows } = await client.query<{ name: string }>("select name from schema_migrations");
  const applied = new Set(rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(new URL(file, dir), "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into schema_migrations (name) values ($1)", [file]);
      await client.query("commit");
      console.log(`applied ${file}`);
    } catch (err) {
      await client.query("rollback");
      throw new Error(`${file} failed: ${err instanceof Error ? err.message : err}`);
    }
  }
  console.log("migrations up to date");
} finally {
  await client.end();
}
