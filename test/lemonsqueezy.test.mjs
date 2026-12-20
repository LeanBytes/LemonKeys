// The Lemon Squeezy import against the dev database, with Lemon Squeezy's API simulated. A live and a test-mode API key each
// see only their own mode, so neither import may touch the other mode's keys or activations. Runs without the app.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, test } from "node:test";

process.env.DATABASE_URL ??= "postgres://postgres:postgres@localhost:54322/postgres";
process.env.ENCRYPTION_KEY ??= "test";
// lib/ imports its siblings without an extension, as Next resolves them.
registerHooks({
  resolve: (spec, ctx, next) => next(ctx.parentURL?.endsWith(".ts") && /^\.\.?\/[^.]+$/.test(spec) ? `${spec}.ts` : spec, ctx),
});
const { importFromLemonSqueezy, syncLemonSqueezyKey } = await import("../lib/lemonsqueezy.ts");
const { pool, q } = await import("../lib/db.ts");
const { decrypt } = await import("../lib/secrets.ts");

// One license key with one activation, as a store in one mode returns them.
const store = (testMode, id) => ({
  testMode,
  key: {
    id: String(id),
    type: "license-keys",
    attributes: {
      key: randomUUID(), status: "active", disabled: false, activation_limit: 3, expires_at: null,
      created_at: "2026-01-01T00:00:00Z", store_id: 1, order_id: id, order_item_id: id, product_id: 70 + id, customer_id: 1,
      user_name: "Jane Doe", user_email: "jane@example.com", test_mode: testMode,
    },
  },
  item: { id: String(id), type: "order-items", attributes: { product_name: "App", variant_id: 80 + id, variant_name: "Default" } },
  instances: [
    {
      id: String(id),
      type: "license-key-instances",
      attributes: { identifier: randomUUID(), license_key_id: id, name: "Mac", created_at: "2026-01-02T00:00:00Z" },
    },
  ],
});
const LIVE = `live-${randomUUID()}`;
const TEST = `test-${randomUUID()}`;
const stores = { [LIVE]: store(false, 1), [TEST]: store(true, 2) };
globalThis.fetch = async (url, init) => {
  const s = stores[init.headers.Authorization.replace("Bearer ", "")];
  const page = { page: { lastPage: 1, total: 1 } };
  const body = {
    "/v1/users/me": { data: {}, meta: { test_mode: s.testMode } },
    "/v1/license-keys": { data: [s.key], included: [s.item], meta: page },
    [`/v1/license-keys/${s.key.id}`]: { data: s.key, included: [s.item] },
    "/v1/license-key-instances": { data: s.instances, meta: page },
  }[new URL(url).pathname];
  return body ? Response.json(body) : new Response("not found", { status: 404 });
};

const tenant = `test-${randomUUID()}`;
await q("insert into tenants (id) values ($1)", [tenant]);
after(async () => {
  await q("delete from tenants where id = $1", [tenant]); // cascades to keys, activations and products
  await pool.end();
});
const activations = () =>
  q("select k.test_mode from instances i join license_keys k on k.id = i.license_key_id where k.tenant_id = $1 order by 1", [tenant]);

test("live and test-mode keys import side by side, each mode with its own API key", async () => {
  assert.equal((await importFromLemonSqueezy(tenant, LIVE, "http://localhost:3000")).testMode, false);
  assert.equal((await importFromLemonSqueezy(tenant, TEST, "http://localhost:3000")).testMode, true);
  const keys = await q("select ls_id, test_mode from license_keys where tenant_id = $1 order by ls_id", [tenant]);
  assert.deepEqual(keys, [{ ls_id: 1, test_mode: false }, { ls_id: 2, test_mode: true }]);
  assert.deepEqual(await activations(), [{ test_mode: false }, { test_mode: true }]); // the test import kept the live one
  const [t] = await q("select ls_api_key, ls_test_api_key from tenants where id = $1", [tenant]);
  assert.deepEqual([decrypt(t.ls_api_key), decrypt(t.ls_test_api_key)], [LIVE, TEST]);
  // Only live variants become products: keys from Stripe test checkouts are issued as the live product.
  assert.deepEqual(await q("select product_id from products where tenant_id = $1", [tenant]), [{ product_id: 71 }]);
});

test("a deactivation on Lemon Squeezy is mirrored within its own mode only", async () => {
  stores[LIVE].instances = [];
  await importFromLemonSqueezy(tenant, LIVE, "http://localhost:3000"); // Sync now
  assert.deepEqual(await activations(), [{ test_mode: true }]);
});

test("a webhook for a test-mode key syncs it with the test-mode API key", async () => {
  stores[TEST].key.attributes.disabled = true;
  await syncLemonSqueezyKey(tenant, 2, true); // the live API key can't see this key: Lemon Squeezy would answer 404
  assert.deepEqual(await q("select disabled from license_keys where tenant_id = $1 and ls_id = 2", [tenant]), [{ disabled: true }]);
});

test("a second Lemon Squeezy login keeps the first login's activations", async () => {
  const OTHER = `live-${randomUUID()}`; // a separate login, e.g. one per company: its API key doesn't see the first one's keys
  stores[OTHER] = store(false, 3);
  stores[LIVE].instances = store(false, 1).instances;
  const withActivations = () =>
    q("select k.ls_id from instances i join license_keys k on k.id = i.license_key_id where k.tenant_id = $1 order by 1", [tenant]);
  await importFromLemonSqueezy(tenant, LIVE, "http://localhost:3000");
  await importFromLemonSqueezy(tenant, OTHER, "http://localhost:3000");
  assert.deepEqual(await withActivations(), [{ ls_id: 1 }, { ls_id: 2 }, { ls_id: 3 }]);
  stores[OTHER].instances = [];
  await importFromLemonSqueezy(tenant, OTHER, "http://localhost:3000"); // Sync now, after a deactivation on Lemon Squeezy
  assert.deepEqual(await withActivations(), [{ ls_id: 1 }, { ls_id: 2 }]);
});
