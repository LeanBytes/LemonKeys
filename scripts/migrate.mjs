// Applies db/migrations/*.sql in order, once each. Runs on container start and before Vercel production builds.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { sslFor } from "../db/ssl.mjs";

// Preview deployments never touch the database.
if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") process.exit(0);

const dir = new URL("../db/migrations/", import.meta.url);
const url = process.env.DATABASE_URL;
const client = new pg.Client({ connectionString: url, ssl: sslFor(url) });
await client.connect();
try {
  // Everything in one transaction: Supabase's transaction pooler can't hold a session-level lock.
  await client.query("begin");
  await client.query("select pg_advisory_xact_lock(727210)"); // one migrator at a time
  await client.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  await client.query("alter table schema_migrations enable row level security"); // closed to the Data API, like every table
  const done = new Set((await client.query("select name from schema_migrations")).rows.map((r) => r.name));
  for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(name)) continue;
    await client.query(await readFile(new URL(name, dir), "utf8"));
    await client.query("insert into schema_migrations (name) values ($1)", [name]);
    console.log(`migrated ${name}`);
  }
  // Lemon Squeezy shuts down on 2027-03-31. A month later the stored API keys have no use left: delete them.
  if (Date.now() > Date.parse("2027-04-30T00:00:00Z")) {
    const { rowCount } = await client.query(
      "update tenants set ls_api_key = null, ls_test_api_key = null where ls_api_key is not null or ls_test_api_key is not null",
    );
    if (rowCount) console.log(`deleted ${rowCount} stored Lemon Squeezy API keys`);
  }
  await client.query("commit");
} finally {
  await client.end(); // without the commit, the server rolls everything back
}
