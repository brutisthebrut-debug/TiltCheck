// Noninteractive, additive-only schema guard for production startup.
//
// Why this exists: `drizzle-kit push` can require an interactive TTY prompt
// (rename / data-loss decisions). Render start commands have no TTY, so the
// push failed and recently added columns never reached the live database,
// while the new code queried them and returned HTTP 500.
//
// Safety contract:
// - Only ADD COLUMN IF NOT EXISTS for known additive columns, one
//   non-destructive default change, and one lock-preserving backfill.
// - No drops, renames, type changes, truncates, or data deletion, ever.
// - Fails closed: any error exits nonzero so startup stops instead of
//   serving code against a schema it cannot query.
// - Future schema changes that are not purely additive need a reviewed
//   migration, not an addition to this file by reflex.
import pg from "pg";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.error("ensure-schema: DATABASE_URL must be set");
  process.exit(1);
}

const statements = [
  // Demo / benchmarking consent columns (users).
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_demo" boolean NOT NULL DEFAULT false`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "included_in_benchmarks" boolean NOT NULL DEFAULT false`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "benchmarking_consent_at" timestamp with time zone`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "benchmarking_consent_version" text`,
  // Benchmarking is explicit opt-in: new rows must default excluded even if
  // the column was created under the old silent default-on schema. Existing
  // rows are flipped off by the app boot path, which also invalidates
  // cached aggregates; this only fixes the column default.
  `ALTER TABLE "users" ALTER COLUMN "included_in_benchmarks" SET DEFAULT false`,
  // Ever-settled lock columns (bets / parlays).
  `ALTER TABLE "bets" ADD COLUMN IF NOT EXISTS "first_settled_at" timestamp with time zone`,
  `ALTER TABLE "bets" ADD COLUMN IF NOT EXISTS "correction_notes" jsonb NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE "parlays" ADD COLUMN IF NOT EXISTS "first_settled_at" timestamp with time zone`,
  `ALTER TABLE "parlays" ADD COLUMN IF NOT EXISTS "correction_notes" jsonb NOT NULL DEFAULT '[]'::jsonb`,
  // Considered passes (Pass Counts). Additive table creation only: no
  // stake/payout/profit/result columns exist by design.
  `CREATE TABLE IF NOT EXISTS "considered_passes" (
     "id" serial PRIMARY KEY,
     "user_id" integer NOT NULL REFERENCES "users"("id"),
     "sport" text NOT NULL,
     "event" text NOT NULL,
     "bet_type" text NOT NULL,
     "pick_considered" text NOT NULL,
     "odds_considered" integer NOT NULL,
     "event_starts_at" timestamp with time zone NOT NULL,
     "pass_reason" text NOT NULL,
     "if_then_rule" text NOT NULL,
     "rationale" text,
     "rationale_shared" boolean NOT NULL DEFAULT false,
     "created_at" timestamp with time zone NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS "considered_passes_user_created_idx" ON "considered_passes" ("user_id", "created_at")`,
  // Lock-preserving backfill: a play that was settled before
  // first_settled_at existed is ever-settled as of its settled_at.
  `UPDATE "bets" SET "first_settled_at" = "settled_at" WHERE "first_settled_at" IS NULL AND "settled_at" IS NOT NULL`,
  `UPDATE "parlays" SET "first_settled_at" = "settled_at" WHERE "first_settled_at" IS NULL AND "settled_at" IS NOT NULL`,
];

const requiredColumns = [
  ["users", "is_demo"],
  ["users", "included_in_benchmarks"],
  ["users", "benchmarking_consent_at"],
  ["users", "benchmarking_consent_version"],
  ["bets", "first_settled_at"],
  ["bets", "correction_notes"],
  ["parlays", "first_settled_at"],
  ["parlays", "correction_notes"],
  ["considered_passes", "id"],
  ["considered_passes", "user_id"],
  ["considered_passes", "event_starts_at"],
  ["considered_passes", "pass_reason"],
  ["considered_passes", "if_then_rule"],
  ["considered_passes", "rationale_shared"],
];

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 15000,
});
let client;

try {
  client = await pool.connect();
  await client.query("SET lock_timeout = '15s'");
  await client.query("SET statement_timeout = '60s'");
  await client.query("BEGIN");
  // Serialize concurrent startups (deploy overlap) on one advisory lock.
  await client.query("SELECT pg_advisory_xact_lock($1)", [20261227]);
  for (const statement of statements) {
    await client.query(statement);
  }
  const { rows } = await client.query(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (table_name, column_name) IN (${requiredColumns
          .map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`)
          .join(", ")})`,
    requiredColumns.flat(),
  );
  const found = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`));
  const missing = requiredColumns
    .map(([t, c]) => `${t}.${c}`)
    .filter((name) => !found.has(name));
  if (missing.length > 0) {
    throw new Error(`required columns still missing: ${missing.join(", ")}`);
  }
  await client.query("COMMIT");
  console.log(
    `ensure-schema: ok (${requiredColumns.length} required columns present)`,
  );
} catch (error) {
  if (client) await client.query("ROLLBACK").catch(() => {});
  console.error(
    `ensure-schema: failed, startup blocked: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
  process.exitCode = 1;
} finally {
  if (client) client.release();
  await pool.end();
}
