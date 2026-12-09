// End-to-end check of the Lemon Squeezy-compatible License API against a running app + database.
//   docker compose up -d db && npm run dev    (or: docker compose up)
//   npm test
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const APP = process.env.TEST_APP_URL ?? "http://localhost:3000";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:54322/postgres" });
await db.connect();

const tenant = `test-${randomUUID()}`;
await db.query("insert into tenants (id) values ($1)", [tenant]);
after(async () => {
  await db.query("delete from tenants where id = $1", [tenant]); // cascades to keys and activations
  await db.end();
});

const META = {
  store_id: 1,
  order_id: 2,
  order_item_id: 3,
  product_id: 4,
  product_name: "Example Product",
  variant_id: 5,
  variant_name: "Default",
  customer_id: 6,
  customer_name: "Jane",
  customer_email: "jane@example.com",
};

async function key(fields = {}) {
  const cols = { tenant_id: tenant, key: randomUUID(), source: "manual", activation_limit: 2, ...META, ...fields };
  const names = Object.keys(cols);
  await db.query(`insert into license_keys (${names}) values (${names.map((_, i) => `$${i + 1}`)})`, Object.values(cols));
  return cols.key;
}

async function call(action, params, json = false) {
  const res = await fetch(`${APP}/v1/licenses/${action}`, {
    method: "POST",
    headers: { Accept: "application/json", ...(json && { "Content-Type": "application/json" }) },
    body: json ? JSON.stringify(params) : new URLSearchParams(params),
  });
  return { status: res.status, body: await res.json(), headers: res.headers };
}

test("unknown key: byte-for-byte the Lemon Squeezy 404", async () => {
  const r = await call("validate", { license_key: randomUUID() });
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { valid: false, error: "license_key not found." });
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
});

test("missing fields: Laravel-style 422 like Lemon Squeezy", async () => {
  const r = await call("activate", {});
  assert.equal(r.status, 422);
  assert.deepEqual(r.body, {
    message: "The license key field is required. (and 1 more error)",
    errors: {
      license_key: ["The license key field is required."],
      instance_name: ["The instance name field is required."],
    },
  });
});

test("activate, validate, hit the limit, deactivate", async () => {
  const k = await key();
  const a = await call("activate", { license_key: k, instance_name: "MacBook" });
  assert.equal(a.status, 200);
  assert.deepEqual(Object.keys(a.body), ["activated", "error", "license_key", "instance", "meta"]);
  assert.deepEqual(Object.keys(a.body.license_key), ["id", "status", "key", "activation_limit", "activation_usage", "created_at", "expires_at", "test_mode"]);
  assert.equal(a.body.license_key.test_mode, false);
  assert.equal(a.body.activated, true);
  assert.equal(a.body.error, null);
  assert.equal(a.body.license_key.status, "active");
  assert.equal(a.body.license_key.activation_usage, 1);
  assert.match(a.body.license_key.created_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000000Z$/);
  assert.deepEqual(a.body.meta, META);
  const instanceId = a.body.instance.id;

  // JSON body, padded upper-case key: LS trims input and matches keys case-insensitively
  const v = await call("validate", { license_key: ` ${k.toUpperCase()} `, instance_id: instanceId }, true);
  assert.equal(v.status, 200);
  assert.deepEqual(Object.keys(v.body), ["valid", "error", "license_key", "instance", "meta"]);
  assert.equal(v.body.valid, true);
  assert.equal(v.body.instance.name, "MacBook");
  assert.equal((await call("validate", { license_key: k })).body.instance, null);
  assert.equal((await call("validate", { license_key: k, instance_id: randomUUID() })).status, 404);

  await call("activate", { license_key: k, instance_name: "iMac" });
  const full = await call("activate", { license_key: k, instance_name: "third" });
  assert.equal(full.status, 400);
  assert.deepEqual(Object.keys(full.body), ["activated", "error", "license_key", "meta"]);
  assert.equal(full.body.error, "This license key has reached the activation limit.");

  const d = await call("deactivate", { license_key: k, instance_id: instanceId });
  assert.equal(d.status, 200);
  assert.deepEqual(Object.keys(d.body), ["deactivated", "error", "license_key", "meta"]);
  assert.equal(d.body.license_key.activation_usage, 1);
  assert.equal((await call("deactivate", { license_key: k, instance_id: instanceId })).status, 404);
});

test("unlimited key, and status returns to inactive", async () => {
  const k = await key({ activation_limit: null });
  const ids = [];
  for (const name of ["a", "b", "c"]) ids.push((await call("activate", { license_key: k, instance_name: name })).body.instance.id);
  for (const id of ids) await call("deactivate", { license_key: k, instance_id: id });
  const v = await call("validate", { license_key: k });
  assert.equal(v.body.license_key.status, "inactive");
  assert.equal(v.body.license_key.activation_limit, null);
});

test("disabled and expired keys are refused", async () => {
  const disabled = await key({ disabled: true });
  const a = await call("activate", { license_key: disabled, instance_name: "x" });
  assert.equal(a.status, 400);
  assert.equal(a.body.license_key.status, "disabled");
  const expired = await key({ expires_at: new Date(Date.now() - 60_000) });
  const v = await call("validate", { license_key: expired });
  assert.equal(v.status, 400);
  assert.equal(v.body.valid, false);
  assert.equal(v.body.license_key.status, "expired");
});

test("Lemon Squeezy webhook rejects a bad signature", async () => {
  const res = await fetch(`${APP}/api/webhooks/lemonsqueezy/${tenant}`, { method: "POST", headers: { "X-Signature": "00" }, body: "{}" });
  assert.equal(res.status, 401);
});

test("tenant past its grace period is rejected", async () => {
  const k = await key();
  await db.query("update tenants set grace_ends_at = now() - interval '1 minute' where id = $1", [tenant]);
  const r = await call("validate", { license_key: k });
  assert.equal(r.status, 400);
  assert.equal(r.body.valid, false);
});
