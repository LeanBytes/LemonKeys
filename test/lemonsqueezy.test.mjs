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
const { importFromLemonSqueezy, refreshInstances, syncLemonSqueezyKey } = await import("../lib/lemonsqueezy.ts");
const { handleLicenseRequest } = await import("../lib/license-api.ts");
const { pool, q } = await import("../lib/db.ts");
const { decrypt } = await import("../lib/secrets.ts");
const { buyerChange, labelsChange, searchKeys, updateKeyFields } = await import("../lib/keys.ts");

// The stores of a login. Each key belongs to one of them, and its name comes from that store's own record.
// The store's revenue and sales totals are in the answer too: none of them may be kept.
const STORE_LIST = [
  {
    id: "1",
    type: "stores",
    attributes: { name: "Test store", total_revenue: 990000, thirty_day_revenue: 12000, total_sales: 9, thirty_day_sales: 1, plan: "pro" },
  },
];
// One license key with one activation, as a store in one mode returns them.
const store = (testMode, id, { storeId = 1, storeList = STORE_LIST } = {}) => ({
  testMode,
  lsStores: storeList,
  key: {
    id: String(id),
    type: "license-keys",
    attributes: {
      key: randomUUID(), status: "active", disabled: false, activation_limit: 3, expires_at: null,
      created_at: "2026-01-01T00:00:00Z", store_id: storeId, order_id: id, order_item_id: id, product_id: 70 + id, customer_id: 1,
      user_name: "Jane Doe", user_email: "jane@example.com", test_mode: testMode,
    },
  },
  item: { id: String(id), type: "order-items", attributes: { product_name: "App", variant_id: 80 + id, variant_name: "Default" } },
  order: {
    id: String(id),
    type: "orders",
    attributes: { order_number: 1000 + id, identifier: randomUUID(), user_name: "Jane Doe", user_email: "jane@example.com", total: 1500, refunded: false, created_at: "2025-12-31T00:00:00Z" },
  },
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
  const more = s.more ?? []; // more keys of the same login, e.g. in its second store
  const page = { page: { lastPage: 1, total: 1 } };
  const forKey = new URL(url).searchParams.get("filter[license_key_id]");
  const instances = [...s.instances, ...more.flatMap((x) => x.instances)].filter(
    (i) => !forKey || String(i.attributes.license_key_id) === forKey,
  );
  // keyLookups: how many more times the key itself answers before Lemon Squeezy fails with a 503.
  if (new URL(url).pathname === `/v1/license-keys/${s.key.id}` && s.keyLookups !== undefined && s.keyLookups-- <= 0)
    return new Response("unavailable", { status: 503 });
  // keyGate: the key itself answers only once this promise resolves.
  if (new URL(url).pathname === `/v1/license-keys/${s.key.id}` && s.keyGate) await s.keyGate;
  // orderFails: the order answers with a 503, as Lemon Squeezy does when it is down.
  if (new URL(url).pathname === `/v1/orders/${s.order.id}` && s.orderFails) return new Response("unavailable", { status: 503 });
  const { pathname, searchParams } = new URL(url);
  const other = more.find((x) => pathname === `/v1/license-keys/${x.key.id}` || pathname === `/v1/orders/${x.order.id}`);
  if (other) {
    return Response.json(pathname.startsWith("/v1/orders/") ? { data: other.order } : { data: other.key, included: [other.item] });
  }
  // Webhooks: none registered yet; each new one is recorded by its store's ID.
  if (pathname === "/v1/webhooks") {
    if (init.method !== "POST") return Response.json({ data: [], meta: page });
    (s.hooked ??= []).push(JSON.parse(init.body).data.relationships.store.data.id);
    return Response.json({ data: {} });
  }
  // itemFails: the key's order item can't be read, neither with the key nor on its own.
  if (pathname === `/v1/license-keys/${s.key.id}/order-item` && s.itemFails) return new Response("unavailable", { status: 503 });
  // itemNull: the order item answers 200 with no data, as JSON:API allows for an empty related resource.
  if (pathname === `/v1/license-keys/${s.key.id}/order-item` && s.itemNull) return Response.json({ data: null });
  // ordersPage2Fails: the second page of orders answers with a 503, after the first one.
  if (pathname === "/v1/orders" && s.ordersPage2Fails && searchParams.get("page[number]") === "2")
    return new Response("unavailable", { status: 503 });
  const one = pathname.match(/^\/v1\/stores\/(\d+)$/);
  if (one) {
    const found = s.lsStores.find((x) => x.id === one[1]);
    return found ? Response.json({ data: found }) : new Response("not found", { status: 404 });
  }
  const body = {
    "/v1/users/me": { data: {}, meta: { test_mode: s.testMode } },
    "/v1/license-keys": { data: [s.key, ...more.map((x) => x.key)], included: [s.item, ...more.map((x) => x.item)], meta: page },
    [`/v1/license-keys/${s.key.id}`]: { data: s.key, included: s.itemFails || s.itemNull ? undefined : [s.item] },
    "/v1/license-key-instances": { data: instances, meta: page },
    // ordersOmitted / storesOmitted: the list answers 200 but leaves out this login's order and store.
    "/v1/orders": {
      data: s.ordersOmitted ? [] : [s.order, ...more.map((x) => x.order)],
      meta: { page: { lastPage: s.ordersPage2Fails ? 2 : 1, total: 1 } },
    },
    [`/v1/orders/${s.order.id}`]: { data: s.order },
    "/v1/stores": { data: s.storesOmitted ? [] : s.lsStores, meta: page },
  }[pathname];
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
  // Two separate logins, e.g. one per company: neither API key sees the other's keys.
  const [A, B] = [`live-${randomUUID()}`, `live-${randomUUID()}`];
  stores[A] = store(false, 3);
  stores[B] = store(false, 4);
  const [a, b] = [stores[A].instances[0].attributes.identifier, stores[B].instances[0].attributes.identifier];
  const kept = () =>
    q(
      `select k.ls_id, i.id from instances i join license_keys k on k.id = i.license_key_id
       where k.tenant_id = $1 and k.ls_id in (3, 4) order by 1`,
      [tenant],
    );
  const validate = (instance_id) =>
    handleLicenseRequest("validate", { license_key: stores[A].key.attributes.key, instance_id }, false);

  await importFromLemonSqueezy(tenant, A, "http://localhost:3000");
  await importFromLemonSqueezy(tenant, B, "http://localhost:3000");
  assert.deepEqual(await kept(), [{ ls_id: 3, id: a }, { ls_id: 4, id: b }]);

  // An unknown instance refreshes A's key with the stored API key, which is now B's and doesn't see A's key.
  assert.equal((await validate(randomUUID())).status, 404);
  assert.equal((await validate(a)).body.valid, true);
  assert.deepEqual(await kept(), [{ ls_id: 3, id: a }, { ls_id: 4, id: b }]);

  stores[B].instances = [];
  await importFromLemonSqueezy(tenant, B, "http://localhost:3000"); // Sync now, after a deactivation on Lemon Squeezy
  assert.deepEqual(await kept(), [{ ls_id: 3, id: a }]);
});

test("a webhook removes the last activation of a key after a deactivation on Lemon Squeezy", async () => {
  const C = `live-${randomUUID()}`;
  stores[C] = store(false, 5);
  await importFromLemonSqueezy(tenant, C, "http://localhost:3000");
  stores[C].instances = [];
  stores[C].keyLookups = 1; // the webhook's own lookup of the key answers; a second one would fail
  await syncLemonSqueezyKey(tenant, 5, false);
  const left = await q(
    "select i.id from instances i join license_keys k on k.id = i.license_key_id where k.tenant_id = $1 and k.ls_id = 5",
    [tenant],
  );
  assert.deepEqual(left, []);
});

test("a refresh keeps an activation imported while it checks the key", async () => {
  const D = `live-${randomUUID()}`;
  stores[D] = store(false, 6);
  const activation = stores[D].instances[0];
  stores[D].instances = [];
  await importFromLemonSqueezy(tenant, D, "http://localhost:3000");

  let release;
  stores[D].keyGate = new Promise((resolve) => (release = resolve));
  const refresh = refreshInstances(tenant, D, 6); // sees no activations, then waits on its lookup of the key
  await new Promise((resolve) => setTimeout(resolve, 50));
  // Meanwhile a device activates on Lemon Squeezy and a webhook imports the activation.
  stores[D].instances = [activation];
  stores[D].keyGate = undefined;
  await syncLemonSqueezyKey(tenant, 6, false);
  release();
  await refresh;

  const left = await q(
    "select i.id from instances i join license_keys k on k.id = i.license_key_id where k.tenant_id = $1 and k.ls_id = 6",
    [tenant],
  );
  assert.deepEqual(left, [{ id: activation.attributes.identifier }]);
});

// The order a key came from, as Lemon Squeezy sent it, read back the way the dashboard reads it.
const orderNumber = async (lsId) =>
  (await q("select ls_record #>> '{order,attributes,order_number}' as n from license_keys where tenant_id = $1 and ls_id = $2", [tenant, lsId]))[0].n;
const clearOrder = (lsId) => q("update license_keys set ls_record = null where tenant_id = $1 and ls_id = $2", [tenant, lsId]);

const SEVEN = `live-${randomUUID()}`; // a live API key of its own, for key 7

test("an import keeps each key's order and order item as Lemon Squeezy sent them", async () => {
  stores[SEVEN] = store(false, 7);
  await importFromLemonSqueezy(tenant, SEVEN, "http://localhost:3000");
  const [row] = await q("select ls_record from license_keys where tenant_id = $1 and ls_id = 7", [tenant]);
  assert.equal(row.ls_record.key.attributes.key, stores[SEVEN].key.attributes.key);
  assert.deepEqual(row.ls_record.order, stores[SEVEN].order);
  assert.deepEqual(row.ls_record.order_item, stores[SEVEN].item);
  // Only the store's ID and name are kept: its revenue and sales totals stay out.
  assert.deepEqual(row.ls_record.store, { id: "1", type: "stores", attributes: { name: "Test store" } });
  assert.equal(await orderNumber(7), "1007");
});

test("a key imported before order data existed gets it on the next import", async () => {
  await clearOrder(7);
  assert.equal(await orderNumber(7), null);
  await importFromLemonSqueezy(tenant, SEVEN, "http://localhost:3000");
  assert.equal(await orderNumber(7), "1007");
});

test("a webhook fills in the order of the key it syncs", async () => {
  await clearOrder(7);
  await syncLemonSqueezyKey(tenant, 7, false); // the stored live API key is SEVEN's: the last import above
  assert.equal(await orderNumber(7), "1007");
});

test("a failed order fetch keeps the stored order and the key still syncs", async () => {
  const H = `live-${randomUUID()}`;
  stores[H] = store(false, 9);
  await importFromLemonSqueezy(tenant, H, "http://localhost:3000");
  assert.equal(await orderNumber(9), "1009");
  stores[H].orderFails = true;
  stores[H].key.attributes.disabled = true;
  await syncLemonSqueezyKey(tenant, 9, false);
  assert.equal(await orderNumber(9), "1009");
  assert.deepEqual(await q("select disabled from license_keys where tenant_id = $1 and ls_id = 9", [tenant]), [{ disabled: true }]);
});

test("the License API answers without any order data", async () => {
  const res = await handleLicenseRequest(
    "validate",
    { license_key: stores[SEVEN].key.attributes.key, instance_id: stores[SEVEN].instances[0].attributes.identifier },
    false,
  );
  assert.equal(res.body.valid, true);
  // meta keeps its order_id and order_item_id, as before; only the stored order record must stay out.
  assert.doesNotMatch(JSON.stringify(res.body), /order_number|ls_record|"order":|"order_item":/);
});

test("a sync whose order item can't be read, or answers empty, keeps the stored order item", async () => {
  const I = `live-${randomUUID()}`;
  stores[I] = store(false, 11);
  await importFromLemonSqueezy(tenant, I, "http://localhost:3000"); // the stored key for the syncs below
  for (const failure of [{ itemFails: true }, { itemNull: true }]) {
    Object.assign(stores[I], { itemFails: false, itemNull: false }, failure);
    stores[I].key.attributes.disabled = true;
    await syncLemonSqueezyKey(tenant, 11, false);
    const [row] = await q("select ls_record, disabled from license_keys where tenant_id = $1 and ls_id = 11", [tenant]);
    assert.deepEqual(row.ls_record.order_item, stores[I].item, JSON.stringify(failure));
    assert.equal(row.ls_record.order.attributes.order_number, 1011);
    assert.equal(row.disabled, true); // the key itself still synced
  }
});

test("a key gets the name of its own store, on a one-time import and on a webhook", async () => {
  const S = `live-${randomUUID()}`;
  const storeList = [
    { id: "21", type: "stores", attributes: { name: "Alpha" } },
    { id: "22", type: "stores", attributes: { name: "Beta" } },
  ];
  stores[S] = store(false, 12, { storeId: 22, storeList });
  const name = () =>
    q("select ls_record #>> '{store,attributes,name}' as n from license_keys where tenant_id = $1 and ls_id = 12", [tenant]);
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000", false); // a one-time import: no key stored
  assert.deepEqual(await name(), [{ n: "Beta" }]);
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000"); // keeps syncing: the key is stored
  // Rename the store before the webhook: a webhook that kept the stored name would still say Beta.
  storeList[1].attributes.name = "Gamma";
  stores[S].key.attributes.disabled = true;
  await syncLemonSqueezyKey(tenant, 12, false);
  assert.deepEqual(await name(), [{ n: "Gamma" }]);
});

test("a list that leaves out a key's order or store reports the order data as incomplete", async () => {
  const M = `live-${randomUUID()}`;
  stores[M] = store(false, 14);
  stores[M].ordersOmitted = true; // the orders list answers 200 without this key's order
  const first = await importFromLemonSqueezy(tenant, M, "http://localhost:3000");
  assert.equal(first.orderDataComplete, false);
  assert.equal(await orderNumber(14), null);

  stores[M].ordersOmitted = false;
  stores[M].storesOmitted = true; // the stores list answers 200 without this key's store
  stores[M].key.attributes.disabled = true;
  const second = await importFromLemonSqueezy(tenant, M, "http://localhost:3000");
  assert.equal(second.orderDataComplete, false);
  assert.equal(await orderNumber(14), "1014");
  assert.deepEqual(await q("select disabled from license_keys where tenant_id = $1 and ls_id = 14", [tenant]), [{ disabled: true }]);
});

test("a failed page of orders keeps the keys and reports that the order data is incomplete", async () => {
  const P = `live-${randomUUID()}`;
  stores[P] = store(false, 13);
  assert.equal((await importFromLemonSqueezy(tenant, P, "http://localhost:3000")).orderDataComplete, true);
  assert.equal(await orderNumber(13), "1013");
  stores[P].ordersPage2Fails = true;
  stores[P].key.attributes.disabled = true;
  const result = await importFromLemonSqueezy(tenant, P, "http://localhost:3000");
  assert.equal(result.orderDataComplete, false);
  assert.equal(await orderNumber(13), "1013"); // the order it had stays
  assert.deepEqual(await q("select disabled from license_keys where tenant_id = $1 and ls_id = 13", [tenant]), [{ disabled: true }]);
});

test("the keys search finds a key by its order number, with or without the #, and only within its seller", async () => {
  const { searchKeys } = await import("../lib/keys.ts");
  // Another seller has a key with the same order number: it must not be found.
  const other = `test-${randomUUID()}`;
  const OTHER = `live-${randomUUID()}`;
  stores[OTHER] = store(false, 7);
  await q("insert into tenants (id) values ($1)", [other]);
  try {
    await importFromLemonSqueezy(other, OTHER, "http://localhost:3000");
    for (const search of ["1007", "#1007"]) {
      const rows = await searchKeys(tenant, search, "", 0, 50);
      assert.deepEqual(rows.map((r) => [r.tenant_id, r.ls_id]), [[tenant, 7]], search);
    }
  } finally {
    await q("delete from tenants where id = $1", [other]);
  }
});

// The key page's form as the browser sends it: the values it showed, and the ones the seller entered.
const keyForm = (shown, entered) => {
  const fd = new FormData();
  fd.set("original_customer_name", shown.name);
  fd.set("customer_name", entered.name);
  fd.set("original_customer_email", shown.email);
  fd.set("customer_email", entered.email);
  return fd;
};
const storedBuyer = (ls) =>
  q(
    "select customer_name, customer_email, customer_name_edited, customer_email_edited from license_keys where tenant_id = $1 and ls_id = $2",
    [tenant, ls],
  );

test("a buyer's name and email edited on the key page survive Sync now and a webhook", async () => {
  const E = `live-${randomUUID()}`;
  stores[E] = store(false, 15);
  await importFromLemonSqueezy(tenant, E, "http://localhost:3000");
  const [{ id, customer_name, customer_email }] = await q(
    "select id, customer_name, customer_email from license_keys where tenant_id = $1 and ls_id = 15",
    [tenant],
  );
  const edited = () => storedBuyer(15);
  const entered = { name: "Jane Buyer", email: "jane.buyer@example.org" };
  await updateKeyFields(tenant, id, {
    disabled: false,
    activationLimit: 3,
    ...buyerChange(keyForm({ name: customer_name, email: customer_email }, entered)),
  });
  // Lemon Squeezy now has other values: neither Sync now nor the webhook may bring them back.
  Object.assign(stores[E].key.attributes, { user_name: "Jane Other", user_email: "other@example.com" });
  await importFromLemonSqueezy(tenant, E, "http://localhost:3000"); // Sync now
  const kept = [
    { customer_name: "Jane Buyer", customer_email: "jane.buyer@example.org", customer_name_edited: true, customer_email_edited: true },
  ];
  assert.deepEqual(await edited(), kept);
  await syncLemonSqueezyKey(tenant, 15, false); // the stored live API key is E's: the last import above
  assert.deepEqual(await edited(), kept);

  const res = await handleLicenseRequest(
    "validate",
    { license_key: stores[E].key.attributes.key, instance_id: stores[E].instances[0].attributes.identifier },
    false,
  );
  assert.equal(res.body.meta.customer_name, "Jane Buyer");
  assert.equal(res.body.meta.customer_email, "jane.buyer@example.org");

  assert.deepEqual((await searchKeys(tenant, "jane.buyer@example.org", "", 0, 50)).map((r) => r.ls_id), [15]);
  assert.deepEqual((await searchKeys(tenant, "Jane Buyer", "", 0, 50)).map((r) => r.ls_id), [15]);
});

test("editing only a buyer's email keeps it through a sync, and the name still follows Lemon Squeezy", async () => {
  const K = `live-${randomUUID()}`;
  stores[K] = store(false, 20);
  await importFromLemonSqueezy(tenant, K, "http://localhost:3000");
  const [{ id, customer_name, customer_email }] = await q(
    "select id, customer_name, customer_email from license_keys where tenant_id = $1 and ls_id = 20",
    [tenant],
  );
  const shown = { name: customer_name, email: customer_email };
  await updateKeyFields(tenant, id, {
    disabled: false,
    activationLimit: 3,
    ...buyerChange(keyForm(shown, { name: customer_name, email: "jane.new@example.org" })),
  });
  // Lemon Squeezy changes the name and its own email: the edited email stays, the name takes Lemon Squeezy's value.
  Object.assign(stores[K].key.attributes, { user_name: "Jane Other", user_email: "other@example.com" });
  await importFromLemonSqueezy(tenant, K, "http://localhost:3000"); // Sync now
  await syncLemonSqueezyKey(tenant, 20, false); // the webhook
  assert.deepEqual(await storedBuyer(20), [
    { customer_name: "Jane Other", customer_email: "jane.new@example.org", customer_name_edited: false, customer_email_edited: true },
  ]);
});

test("a key nobody edited takes Lemon Squeezy's values on sync, and saving unchanged values is not an edit", async () => {
  const F = `live-${randomUUID()}`;
  stores[F] = store(false, 16);
  await importFromLemonSqueezy(tenant, F, "http://localhost:3000");
  stores[F].key.attributes.user_email = "moved@example.com";
  await syncLemonSqueezyKey(tenant, 16, false);
  const row = () => q("select customer_email, customer_email_edited from license_keys where tenant_id = $1 and ls_id = 16", [tenant]);
  assert.deepEqual(await row(), [{ customer_email: "moved@example.com", customer_email_edited: false }]);

  // Saving the page with the values it already shows is not an edit.
  const [{ id }] = await q("select id from license_keys where tenant_id = $1 and ls_id = 16", [tenant]);
  const shown = { name: "", email: "moved@example.com" };
  await updateKeyFields(tenant, id, { disabled: false, activationLimit: 3, ...buyerChange(keyForm(shown, shown)) });
  assert.deepEqual(await row(), [{ customer_email: "moved@example.com", customer_email_edited: false }]);
});

test("a save of the key page that leaves the buyer's details alone keeps a sync that came after the page was opened", async () => {
  const G = `live-${randomUUID()}`;
  stores[G] = store(false, 17);
  await importFromLemonSqueezy(tenant, G, "http://localhost:3000");
  const [{ id, customer_name, customer_email }] = await q(
    "select id, customer_name, customer_email from license_keys where tenant_id = $1 and ls_id = 17",
    [tenant],
  );
  // The page is opened showing the stored values; then a webhook changes the email.
  stores[G].key.attributes.user_email = "changed@example.com";
  await syncLemonSqueezyKey(tenant, 17, false);
  // The seller saves only the activation limit, from the old page.
  const shown = { name: customer_name, email: customer_email };
  await updateKeyFields(tenant, id, { disabled: false, activationLimit: 3, ...buyerChange(keyForm(shown, shown)) });
  assert.deepEqual(await storedBuyer(17), [
    { customer_name, customer_email: "changed@example.com", customer_name_edited: false, customer_email_edited: false },
  ]);
});

test("saving the key page checks only the buyer's details the seller changed", async () => {
  const H = `live-${randomUUID()}`;
  stores[H] = store(false, 18);
  await importFromLemonSqueezy(tenant, H, "http://localhost:3000");
  const [{ id }] = await q("select id from license_keys where tenant_id = $1 and ls_id = 18", [tenant]);
  // Values a sync can store, which the page can't have entered: a name over 200 characters and no email.
  const longName = "Jane ".repeat(41).trim(); // 204 characters
  assert.ok(longName.length > 200);
  await q("update license_keys set customer_name = $3, customer_email = '' where tenant_id = $1 and id = $2", [tenant, id, longName]);
  const stored = () =>
    q("select customer_name, customer_email, customer_name_edited, customer_email_edited, disabled from license_keys where id = $1", [id]);
  const shown = { name: longName, email: "" };

  // Disabling the key with the values unchanged saves, and leaves them alone.
  await updateKeyFields(tenant, id, { disabled: true, activationLimit: null, ...buyerChange(keyForm(shown, shown)) });
  const untouched = [
    { customer_name: longName, customer_email: "", customer_name_edited: false, customer_email_edited: false, disabled: true },
  ];
  assert.deepEqual(await stored(), untouched);

  // A new email must be a valid one; a new name must fit in 200 characters. Nothing is saved when either fails.
  const bad = [
    [{ name: longName, email: "jane" }, "Enter the buyer's email address."],
    [{ name: longName, email: "x".repeat(190) + "@example.com" }, "The buyer's email address is longer than 200 characters."],
    [{ name: "y".repeat(201), email: "" }, "The buyer's name is longer than 200 characters."],
  ];
  for (const [entered, message] of bad) {
    assert.throws(() => buyerChange(keyForm(shown, entered)), { message });
  }
  assert.deepEqual(await stored(), untouched);
});

test("a changed buyer's email must be one address, and adding a space to the shown address is not an edit", async () => {
  const I = `live-${randomUUID()}`;
  stores[I] = store(false, 19);
  await importFromLemonSqueezy(tenant, I, "http://localhost:3000");
  const [{ id, customer_name, customer_email }] = await q(
    "select id, customer_name, customer_email from license_keys where tenant_id = $1 and ls_id = 19",
    [tenant],
  );
  const shown = { name: customer_name, email: customer_email };
  // Not one address: a second "@", a list of addresses, or a space inside. Nothing is saved.
  for (const email of ["jane@@example.org", "first@example.org,second@example.org", "jane @example.org"]) {
    assert.throws(() => buyerChange(keyForm(shown, { name: customer_name, email })), {
      message: "Enter the buyer's email address.",
    });
  }

  // The address as shown, with a trailing space: unchanged, so it is saved without marking the key edited.
  await updateKeyFields(tenant, id, {
    disabled: false,
    activationLimit: 3,
    ...buyerChange(keyForm(shown, { name: customer_name, email: `${customer_email} ` })),
  });
  const notEdited = { customer_name_edited: false, customer_email_edited: false };
  assert.deepEqual(await storedBuyer(19), [{ customer_name, customer_email, ...notEdited }]);

  // A webhook that changes the address after the page was opened is not undone by that save.
  stores[I].key.attributes.user_email = "after-page@example.com";
  await syncLemonSqueezyKey(tenant, 19, false);
  assert.deepEqual(await storedBuyer(19), [{ customer_name, customer_email: "after-page@example.com", ...notEdited }]);
});

// One login with two stores, e.g. an old company's and a new one's, both selling "App". Keys a and b, in stores 1000 + a
// and 1000 + b.
const twoStores = (a, b) => {
  const storeList = [
    { id: String(1000 + a), type: "stores", attributes: { name: "Old Company OÜ" } },
    { id: String(1000 + b), type: "stores", attributes: { name: "LeanBytes" } },
  ];
  const login = store(false, a, { storeId: 1000 + a, storeList });
  login.more = [store(false, b, { storeId: 1000 + b, storeList })];
  return login;
};
const labelsOf = (...ids) =>
  q("select ls_id, labels from license_keys where tenant_id = $1 and ls_id = any($2) order by 1", [tenant, ids]);

test("a login with two stores imports the ticked one only, and Sync now and webhooks leave the other out", async () => {
  const S = `live-${randomUUID()}`;
  stores[S] = twoStores(50, 51);
  const r = await importFromLemonSqueezy(tenant, S, "https://lemonkeys.test", true, { 1050: false, 1051: true });
  assert.deepEqual(await labelsOf(50, 51), [{ ls_id: 50, labels: ["Old Company OÜ"] }]);
  assert.deepEqual([r.keys, r.instances], [1, 1]);
  assert.deepEqual(stores[S].hooked, ["1050"]); // a webhook for the ticked store only
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000"); // Sync now: the choice stands
  await syncLemonSqueezyKey(tenant, 51, false); // a webhook the left-out store still had from before
  assert.deepEqual(await labelsOf(50, 51), [{ ls_id: 50, labels: ["Old Company OÜ"] }]);
});

test("a store left out after its import keeps its keys and activations, and the other store keeps syncing", async () => {
  const S = `live-${randomUUID()}`;
  stores[S] = twoStores(52, 53);
  const [A, B] = [stores[S], stores[S].more[0]];
  const b1 = B.instances[0].attributes.identifier;
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000"); // both stores
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000", true, { 1052: false, 1053: true });
  // On Lemon Squeezy, A's activation a1 is replaced by a2, and B's b1 is deactivated. Then two syncs.
  const a2 = randomUUID();
  A.instances = [
    {
      id: "52b",
      type: "license-key-instances",
      attributes: { identifier: a2, license_key_id: 52, name: "Mac", created_at: "2026-01-03T00:00:00Z" },
    },
  ];
  B.instances = [];
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000");
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000");
  assert.deepEqual(
    await q(
      `select k.ls_id, i.id from instances i join license_keys k on k.id = i.license_key_id
       where k.tenant_id = $1 and k.ls_id in (52, 53) order by 1`,
      [tenant],
    ),
    [{ ls_id: 52, id: a2 }, { ls_id: 53, id: b1 }],
  );
  const res = await handleLicenseRequest("validate", { license_key: B.key.attributes.key, instance_id: b1 }, false);
  assert.equal(res.body.valid, true);
  assert.equal(res.body.meta.store_id, 1053); // the License API keeps the original store ID
});

test("a key starts with its store's name as a label, and labels the seller edits stay through syncs", async () => {
  const S = `live-${randomUUID()}`;
  stores[S] = twoStores(54, 55);
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000");
  assert.deepEqual(await labelsOf(54, 55), [{ ls_id: 54, labels: ["Old Company OÜ"] }, { ls_id: 55, labels: ["LeanBytes"] }]);
  const id = async (lsId) => (await q("select id from license_keys where tenant_id = $1 and ls_id = $2", [tenant, lsId]))[0].id;
  const save = async (lsId, labels, original) => {
    const fd = new FormData();
    fd.set("labels", labels);
    fd.set("original_labels", original);
    const fields = { disabled: false, activationLimit: 3, customerName: null, customerEmail: null, labels: labelsChange(fd) };
    await updateKeyFields(tenant, await id(lsId), fields);
  };
  await save(54, " ", "Old Company OÜ"); // removed
  await save(55, "LeanBytes, VIP, VIP,", "LeanBytes"); // one added, each once
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000");
  await syncLemonSqueezyKey(tenant, 55, false);
  assert.deepEqual(await labelsOf(54, 55), [{ ls_id: 54, labels: [] }, { ls_id: 55, labels: ["LeanBytes", "VIP"] }]);
  assert.deepEqual((await searchKeys(tenant, "", "", 0, 50, "VIP")).map((k) => k.ls_id), [55]);
  const long = new FormData();
  long.set("labels", "x".repeat(101));
  assert.throws(() => labelsChange(long), /up to 100 characters/);
});

test("a key imported before labels existed gets its store's label at the next sync, unless the seller saved labels", async () => {
  const S = `live-${randomUUID()}`;
  stores[S] = twoStores(56, 57);
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000");
  await q("update license_keys set labels = null where tenant_id = $1 and ls_id in (56, 57)", [tenant]);
  // Saving the key page with the (empty) labels field as shown doesn't count as an edit.
  const fd = new FormData();
  fd.set("labels", "");
  fd.set("original_labels", "");
  assert.equal(labelsChange(fd), null);
  await syncLemonSqueezyKey(tenant, 56, false); // a webhook
  await importFromLemonSqueezy(tenant, S, "http://localhost:3000"); // Sync now
  assert.deepEqual(await labelsOf(56, 57), [{ ls_id: 56, labels: ["Old Company OÜ"] }, { ls_id: 57, labels: ["LeanBytes"] }]);
});
