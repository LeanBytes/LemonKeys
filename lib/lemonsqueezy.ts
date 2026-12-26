// Pulls license keys, activations and products out of a Lemon Squeezy store and keeps them in sync.
import { createHmac, timingSafeEqual } from "node:crypto";
import { assertPlan, refreshStanding } from "./billing";
import { q } from "./db";
import { decrypt, encrypt } from "./secrets";

const API = "https://api.lemonsqueezy.com";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Res = { id: string; type: string; attributes: Record<string, any> };
type Doc<T> = { data: T; included?: Res[]; meta?: { page: { lastPage: number; total: number }; test_mode?: boolean } };
// The seller's stores by ID: the name Lemon Squeezy last sent, and whether the seller left the store out of the import.
export type Stores = Record<string, { name?: string; skip?: boolean }>;

async function ls<T>(apiKey: string, path: string, init: RequestInit = {}, timeout = 20_000): Promise<Doc<T>> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + path, {
      ...init,
      headers: {
        Accept: "application/vnd.api+json",
        "Content-Type": "application/vnd.api+json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(timeout),
    });
    // ponytail: fixed 15s backoff, LS sends no Retry-After (limit is 300 requests/minute)
    if (res.status === 429 && attempt < 5) {
      await new Promise((r) => setTimeout(r, 15_000));
      continue;
    }
    if (!res.ok) throw new Error(`Lemon Squeezy API answered ${res.status} for ${path.split("?")[0]}`);
    return res.json();
  }
}

// Every page of a list endpoint (100 per page, the LS maximum).
async function list(apiKey: string, path: string, timeout?: number) {
  const out = { data: [] as Res[], included: [] as Res[] };
  for (let page = 1, last = 1; page <= last; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await ls<Res[]>(apiKey, `${path}${sep}page[size]=100&page[number]=${page}`, {}, timeout);
    out.data.push(...r.data);
    out.included.push(...(r.included ?? []));
    last = r.meta?.page.lastPage ?? 1;
  }
  return out;
}

// The store keeps its ID and name only: its revenue and sales totals are the seller's business figures, not part of an order.
function storeOf(s: Res | null | undefined) {
  return s ? { id: s.id, type: s.type, attributes: { name: s.attributes.name } } : undefined;
}

// The key, its order, its order item and its store are kept as Lemon Squeezy sent them: the order is what a seller looks up
// when a buyer writes in. A missing order leaves ls_record null; a missing item or store is left out, so upsertKeys keeps
// the one stored before. Null (an empty answer) counts as missing.
function keyRow(k: Res, item: Res | null | undefined, order: Res | null | undefined, store: Res | null | undefined) {
  const a = k.attributes;
  return {
    ls_id: Number(k.id),
    key: a.key,
    status: a.status,
    disabled: Boolean(a.disabled) || a.status === "disabled",
    // ponytail: LS doesn't document how "unlimited" is encoded; treat null and 0 as unlimited
    activation_limit: a.activation_limit > 0 ? a.activation_limit : null,
    expires_at: a.expires_at,
    created_at: a.created_at,
    store_id: a.store_id ?? 0,
    order_id: a.order_id ?? 0,
    order_item_id: a.order_item_id ?? 0,
    product_id: a.product_id ?? 0,
    product_name: item?.attributes.product_name ?? "",
    variant_id: item?.attributes.variant_id ?? 0,
    variant_name: item?.attributes.variant_name ?? "",
    customer_id: a.customer_id ?? 0,
    customer_name: a.user_name ?? "",
    customer_email: a.user_email ?? "",
    test_mode: a.test_mode === true,
    labels: store ? [store.attributes.name] : null, // a first import starts the labels with the store's name
    ls_record: order ? { key: k, order, order_item: item ?? undefined, store: storeOf(store) } : null, // undefined members are left out of the JSON
  };
}
type KeyRow = ReturnType<typeof keyRow>;

const KEY_COLS =
  "ls_id bigint, key text, status text, disabled boolean, activation_limit int, expires_at timestamptz, created_at timestamptz, store_id bigint, order_id bigint, order_item_id bigint, product_id bigint, product_name text, variant_id bigint, variant_name text, customer_id bigint, customer_name text, customer_email text, test_mode boolean, labels text[], ls_record jsonb";

async function upsertKeys(tenantId: string, rows: KeyRow[]) {
  for (let i = 0; i < rows.length; i += 500) {
    await q(
      `insert into license_keys (tenant_id, source, ls_id, key, status, disabled, activation_limit, expires_at, created_at,
         store_id, order_id, order_item_id, product_id, product_name, variant_id, variant_name, customer_id, customer_name, customer_email,
         test_mode, labels, ls_record)
       select $1, 'lemonsqueezy', x.* from jsonb_to_recordset($2::jsonb) as x(${KEY_COLS})
       on conflict (tenant_id, ls_id) do update set
         key = excluded.key, status = excluded.status, disabled = excluded.disabled, test_mode = excluded.test_mode,
         activation_limit = excluded.activation_limit, expires_at = excluded.expires_at,
         customer_name = case when license_keys.customer_name_edited then license_keys.customer_name else excluded.customer_name end,
         customer_email = case when license_keys.customer_email_edited then license_keys.customer_email else excluded.customer_email end,
         product_name = coalesce(nullif(excluded.product_name, ''), license_keys.product_name),
         variant_id = coalesce(nullif(excluded.variant_id, 0), license_keys.variant_id),
         variant_name = coalesce(nullif(excluded.variant_name, ''), license_keys.variant_name),
         labels = coalesce(license_keys.labels, excluded.labels), -- set once: what the seller edits stays
         ls_record = case when excluded.ls_record is null then license_keys.ls_record
           else coalesce(license_keys.ls_record, '{}'::jsonb) || excluded.ls_record end,
         updated_at = now()`,
      [tenantId, JSON.stringify(rows.slice(i, i + 500))],
    );
  }
}

// Instance UUIDs are kept, so devices that activated on Lemon Squeezy validate unchanged. An API key only sees its own
// login's keys in its own mode, so only activations of the keys it returned (lsKeyIds) may be deleted.
async function upsertInstances(tenantId: string, instances: Res[], lsKeyIds: number[]) {
  for (let i = 0; i < instances.length; i += 1000) {
    await q(
      `insert into instances (id, license_key_id, name, source, created_at)
       select x.identifier, k.id, coalesce(x.name, ''), 'lemonsqueezy', x.created_at
       from jsonb_to_recordset($2::jsonb) as x(identifier uuid, license_key_id bigint, name text, created_at timestamptz)
       join license_keys k on k.tenant_id = $1 and k.ls_id = x.license_key_id
       on conflict (id) do update set name = excluded.name where instances.license_key_id = excluded.license_key_id`,
      [tenantId, JSON.stringify(instances.slice(i, i + 1000).map((r) => r.attributes))],
    );
  }
  // Mirror deactivations done on Lemon Squeezy. Activations made in LemonKeys are never touched.
  await q(
    `delete from instances i using license_keys k
     where i.license_key_id = k.id and k.tenant_id = $1 and i.source = 'lemonsqueezy'
       and k.ls_id = any($3::bigint[]) and not (i.id = any($2::uuid[]))`,
    [tenantId, instances.map((r) => r.attributes.identifier), lsKeyIds],
  );
}

// keySeen: the caller already fetched this key with this API key, so it belongs to this login.
export async function refreshInstances(tenantId: string, apiKey: string, lsKeyId: number, timeout?: number, keySeen = false) {
  const path = `/v1/license-key-instances?filter[license_key_id]=${lsKeyId}`;
  let { data } = await list(apiKey, path, timeout);
  // Another login's API key sees no activations of this key either: delete them only if this API key sees the key.
  // Read the list again after that check, so an activation imported meanwhile by another sync isn't deleted.
  if (!data.length && !keySeen) {
    await ls(apiKey, `/v1/license-keys/${lsKeyId}`, {}, timeout);
    ({ data } = await list(apiKey, path, timeout));
  }
  await upsertInstances(tenantId, data, [lsKeyId]);
}

// Each live LS variant becomes a product template, so keys issued later carry the same store/product/variant IDs.
// Test-mode variants have IDs of their own and stay out: keys from Stripe test checkouts are issued as the live product.
async function upsertProducts(tenantId: string) {
  await q(
    `insert into products (tenant_id, store_id, product_id, product_name, variant_id, variant_name, activation_limit)
     select distinct on (product_id, variant_id) tenant_id, store_id, product_id, product_name, variant_id, variant_name, activation_limit
     from license_keys where tenant_id = $1 and source = 'lemonsqueezy' and variant_id <> 0 and not test_mode
     order by product_id, variant_id, ls_id desc
     on conflict (tenant_id, product_id, variant_id)
       do update set product_name = excluded.product_name, variant_name = excluded.variant_name`,
    [tenantId],
  );
}

async function registerWebhooks(
  tenantId: string,
  apiKey: string,
  secret: string,
  appUrl: string,
  testMode: boolean,
  stores: Stores,
) {
  if (!appUrl.startsWith("https://")) return false; // Lemon Squeezy can't reach localhost
  const url = `${appUrl}/api/webhooks/lemonsqueezy/${tenantId}`;
  const attributes = { url, events: ["license_key_created", "license_key_updated"], secret };
  for (const store of (await list(apiKey, "/v1/stores")).data) {
    if (stores[store.id]?.skip) continue;
    const hooks = await list(apiKey, `/v1/webhooks?filter[store_id]=${store.id}`);
    // An existing webhook gets the current secret too: a self-hosted reinstall keeps the URL but has a new secret.
    const old = hooks.data.find((h) => h.attributes.url === url);
    const data = old
      ? { type: "webhooks", id: old.id, attributes }
      : {
          type: "webhooks",
          attributes: { ...attributes, test_mode: testMode },
          relationships: { store: { data: { type: "stores", id: store.id } } },
        };
    await ls(apiKey, old ? `/v1/webhooks/${old.id}` : "/v1/webhooks", {
      method: old ? "PATCH" : "POST",
      body: JSON.stringify({ data }),
    });
  }
  return true;
}

// The stored API key of each mode: a test-mode key only sees test data, so test keys sync with a key of their own.
const keyColumn = (testMode: boolean) => (testMode ? "ls_test_api_key" : "ls_api_key");

// The stores an API key sees, for the import form's store picker.
export async function listStores(apiKey: string) {
  return (await list(apiKey, "/v1/stores", 10_000)).data.map((s) => ({ id: s.id, name: String(s.attributes.name) }));
}

// The one-click migration. Idempotent: run it again any time to re-sync.
// keepSync=false imports once: the API key is not stored and no webhooks are registered.
// skip: the seller's choice in the store picker, by store ID (true leaves the store out). Without it, the last choice stands.
export async function importFromLemonSqueezy(
  tenantId: string,
  apiKey: string,
  appUrl: string,
  keepSync = true,
  skip?: Record<string, boolean>,
) {
  const me = await ls(apiKey, "/v1/users/me"); // fails fast on a bad key
  const testMode = me.meta?.test_mode === true;
  await assertPlan(tenantId);

  const all = await list(apiKey, "/v1/license-keys?include=order-item");
  const items = new Map(all.included.filter((r) => r.type === "order-items").map((r) => [Number(r.id), r]));
  if (all.data.some((k) => !items.has(k.attributes.order_item_id))) {
    // ponytail: `include` isn't documented for license keys; fall back to listing every order item
    for (const r of (await list(apiKey, "/v1/order-items")).data) items.set(Number(r.id), r);
  }
  // Order data only adds to the keys: if a list fails, the keys still import and keep the order data they have, and the
  // result says the order data is incomplete.
  const ordersList = await list(apiKey, "/v1/orders").catch(() => null);
  const storesList = await list(apiKey, "/v1/stores").catch(() => null);
  const orders = new Map((ordersList?.data ?? []).map((r) => [Number(r.id), r]));
  const stores = new Map((storesList?.data ?? []).map((r) => [Number(r.id), r]));
  const [{ ls_stores: before }] = await q<{ ls_stores: Stores }>("select ls_stores from tenants where id = $1", [tenantId]);
  const chosen: Stores = { ...before };
  for (const s of storesList?.data ?? []) chosen[s.id] = { ...chosen[s.id], name: s.attributes.name };
  for (const [id, skipped] of Object.entries(skip ?? {})) chosen[id] = { ...chosen[id], skip: skipped };
  // A skipped store's keys keep what they have: they aren't imported, and their activations are neither added nor deleted.
  const keys = all.data.filter((k) => !chosen[String(k.attributes.store_id)]?.skip);
  const rows = keys.map((k) =>
    keyRow(k, items.get(k.attributes.order_item_id), orders.get(k.attributes.order_id), stores.get(k.attributes.store_id)),
  );
  // Complete only if every key found its own order, item and store: a list that answers without one of them is not complete.
  const orderDataComplete = keys.every((k) => {
    const a = k.attributes;
    return (
      (!a.order_id || orders.has(Number(a.order_id))) &&
      (!a.order_item_id || items.has(Number(a.order_item_id))) &&
      (!a.store_id || stores.has(Number(a.store_id)))
    );
  });
  await upsertKeys(tenantId, rows);

  const imported = new Set(rows.map((r) => r.ls_id));
  const instances = (await list(apiKey, "/v1/license-key-instances")).data.filter((i) =>
    imported.has(Number(i.attributes.license_key_id)),
  );
  await upsertInstances(tenantId, instances, [...imported]);
  await upsertProducts(tenantId);

  const [t] = await q(
    `update tenants set ${keyColumn(testMode)} = $2, ls_synced_at = now(), ls_stores = $3
     where id = $1 returning ls_webhook_secret`,
    [tenantId, keepSync ? encrypt(apiKey) : null, JSON.stringify(chosen)],
  );
  const webhooks = keepSync && (await registerWebhooks(tenantId, apiKey, t.ls_webhook_secret, appUrl, testMode, chosen));
  await refreshStanding(tenantId);
  return { keys: rows.length, instances: instances.length, webhooks, kept: keepSync, testMode, orderDataComplete };
}

export async function syncLemonSqueezyKey(tenantId: string, lsKeyId: number, testMode: boolean) {
  const [t] = await q(`select ${keyColumn(testMode)} as api_key, ls_stores from tenants where id = $1`, [tenantId]);
  if (!t?.api_key) return;
  const apiKey = decrypt(t.api_key);
  const r = await ls<Res>(apiKey, `/v1/license-keys/${lsKeyId}?include=order-item`);
  if ((t.ls_stores as Stores)[String(r.data.attributes.store_id)]?.skip) return; // a store the seller left out
  const item =
    r.included?.find((x) => x.type === "order-items") ??
    (await ls<Res>(apiKey, `/v1/license-keys/${lsKeyId}/order-item`).catch(() => null))?.data;
  // A failed order or store fetch leaves the stored record alone; the key still syncs.
  const { order_id: orderId, store_id: storeId } = r.data.attributes;
  const order = orderId ? await ls<Res>(apiKey, `/v1/orders/${orderId}`).then((d) => d.data, () => undefined) : undefined;
  const store = order ? await ls<Res>(apiKey, `/v1/stores/${storeId}`).then((d) => d.data, () => undefined) : undefined;
  await upsertKeys(tenantId, [keyRow(r.data, item, order, store)]);
  await refreshInstances(tenantId, apiKey, lsKeyId, undefined, true);
  await upsertProducts(tenantId);
  await refreshStanding(tenantId);
}

export function verifyLemonSqueezySignature(raw: string, signature: string | null, secret: string) {
  const expected = createHmac("sha256", secret).update(raw).digest();
  const given = Buffer.from(signature ?? "", "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
