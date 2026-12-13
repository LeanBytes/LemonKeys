// The rules that decide what a seller pays and when license checks stop. The SQL rules run against the dev database.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import { fittingPlan, GRACE_END, PLAN_LINE, trialEnds, VALID_KEY } from "../lib/plans.ts";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:54322/postgres" });
await db.connect();
after(() => db.end());

test("the smallest plan that holds the keys", () => {
  assert.equal(fittingPlan(0), "starter");
  assert.equal(fittingPlan(1_000), "starter");
  assert.equal(fittingPlan(1_001), "growth");
  assert.equal(fittingPlan(50_000), "scale");
  assert.equal(fittingPlan(50_001), null); // custom price
  assert.equal(PLAN_LINE, "€9 for 1,000 valid keys, €29 for 10,000, €99 for 50,000");
});

test("only live keys that can still validate count", async () => {
  const { rows } = await db.query(`select count(*)::int n from (values
      (false, false, 'active', null::timestamptz),
      (false, false, 'inactive', now() + interval '1 day'),
      (false, true, 'active', null),
      (false, false, 'expired', null),
      (false, false, 'active', now() - interval '1 second'),
      (true, false, 'active', null)
    ) as k (test_mode, disabled, status, expires_at) where ${VALID_KEY}`);
  assert.equal(rows[0].n, 2);
});

test("without a paid plan, license checks stop 30 days after the trial or the plan ends", async () => {
  const daysLeft = async (age) =>
    Math.round(
      (await db.query(`select (extract(epoch from ${GRACE_END} - now()) / 86400)::float8 d from (select now() - $1::interval as created_at) t`, [age]))
        .rows[0].d,
    );
  assert.equal(await daysLeft("0 days"), 44); // new account: the 14-day trial, then 30 days
  assert.equal(await daysLeft("10 days"), 34); // still in the trial
  assert.equal(await daysLeft("100 days"), 30); // plan ended long after the trial
  assert.equal(trialEnds({ created_at: new Date("2026-12-01T00:00:00Z") }).toISOString(), "2026-12-15T00:00:00.000Z");
});
