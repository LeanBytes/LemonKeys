// Drop-in implementation of the Lemon Squeezy License API (/v1/licenses/activate|validate|deactivate).
// Response shapes, field order, status codes and strings mirror api.lemonsqueezy.com.
import { q, tx } from "./db";
import { diffAnswers } from "./diff";
import { refreshInstances } from "./lemonsqueezy";
import { decrypt } from "./secrets";

export const ACTIONS = ["activate", "validate", "deactivate"] as const;
export type Action = (typeof ACTIONS)[number];

// Probed against api.lemonsqueezy.com on 2026-11-27, except where marked.
const E = {
  notFound: "license_key not found.",
  instanceNotFound: "instance_id not found.", // ponytail: wording unverified, needs a real key to probe
  limit: "This license key has reached the activation limit.", // from the LS docs
  disabled: "This license key is disabled.", // ponytail: wording unverified
  expired: "This license key has expired.", // ponytail: wording unverified
  blocked: "The seller's license service is inactive. Please contact the seller.",
};

const REQUIRED: Record<Action, string[]> = {
  activate: ["license_key", "instance_name"],
  validate: ["license_key"],
  deactivate: ["license_key", "instance_id"],
};
const FLAG = { activate: "activated", validate: "valid", deactivate: "deactivated" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Key = {
  id: number;
  ls_id: number | null;
  tenant_id: string;
  key: string;
  status: string;
  disabled: boolean;
  activation_limit: number | null;
  expires_at: Date | null;
  created_at: Date;
  store_id: number;
  order_id: number;
  order_item_id: number;
  product_id: number;
  product_name: string;
  variant_id: number;
  variant_name: string;
  customer_id: number;
  customer_name: string;
  customer_email: string;
  test_mode: boolean;
  usage: number;
  grace_ends_at: Date | null;
  ls_api_key: string | null;
  ls_test_api_key: string | null;
  api_seen_at: Date | null;
};
type Instance = { id: string; name: string; created_at: Date };
export type Result = { status: number; body: Record<string, unknown> };

// LS prints microseconds but stores whole seconds: 2021-01-24T14:15:07.000000Z
const ts = (d: Date | null) => (d ? d.toISOString().slice(0, 19) + ".000000Z" : null);

export function effectiveStatus(k: Pick<Key, "disabled" | "status" | "expires_at" | "usage">) {
  if (k.disabled) return "disabled";
  if (k.status === "expired" || (k.expires_at && k.expires_at <= new Date())) return "expired";
  return k.usage > 0 ? "active" : "inactive";
}

const licenseKey = (k: Key) => ({
  id: k.ls_id ?? k.id,
  status: effectiveStatus(k),
  key: k.key,
  activation_limit: k.activation_limit,
  activation_usage: k.usage,
  created_at: ts(k.created_at),
  expires_at: ts(k.expires_at),
  test_mode: k.test_mode,
});

const meta = (k: Key) => ({
  store_id: k.store_id,
  order_id: k.order_id,
  order_item_id: k.order_item_id,
  product_id: k.product_id,
  product_name: k.product_name,
  variant_id: k.variant_id,
  variant_name: k.variant_name,
  customer_id: k.customer_id,
  customer_name: k.customer_name,
  customer_email: k.customer_email,
});

const instance = (i: Instance) => ({ id: i.id, name: i.name, created_at: ts(i.created_at) });

// LS (MySQL) matched keys case-insensitively; keep that so keys typed in any case still work.
const KEY_SQL = `select k.*, t.grace_ends_at, t.ls_api_key, t.ls_test_api_key, t.api_seen_at,
    (select count(*) from instances i where i.license_key_id = k.id)::int as usage
  from license_keys k join tenants t on t.id = k.tenant_id where lower(k.key) = lower($1)`;

// track = false: a check from the dashboard, which must not count as the seller's app calling.
export async function handleLicenseRequest(action: Action, input: Record<string, string>, track = true): Promise<Result> {
  const missing = REQUIRED[action].filter((f) => !input[f]);
  if (missing.length) {
    // Laravel validation response, as LS sends it
    const msgs = missing.map((f) => `The ${f.replaceAll("_", " ")} field is required.`);
    const more = msgs.length - 1;
    return {
      status: 422,
      body: {
        message: msgs[0] + (more ? ` (and ${more} more error${more > 1 ? "s" : ""})` : ""),
        errors: Object.fromEntries(missing.map((f, i) => [f, [msgs[i]]])),
      },
    };
  }

  const fail = (status: number, error: string, extra: object = {}): Result => ({
    status,
    body: { [FLAG[action]]: false, error, ...extra },
  });
  const blocked = (k: Key) => k.grace_ends_at !== null && k.grace_ends_at < new Date();
  // The seller's first real request ticks off "Update your app" in the dashboard. Written once per seller.
  const seen = async (k: Key) => {
    if (track && !k.api_seen_at) await q("update tenants set api_seen_at = now() where id = $1 and api_seen_at is null", [k.tenant_id]);
  };

  if (action === "activate") {
    return tx(async (c) => {
      const [k] = (await c.query<Key>(`${KEY_SQL} for update of k`, [input.license_key])).rows;
      if (!k) return fail(404, E.notFound);
      if (blocked(k)) return fail(400, E.blocked);
      await seen(k);
      const status = effectiveStatus(k);
      const known = { license_key: licenseKey(k), meta: meta(k) };
      if (status === "disabled" || status === "expired") return fail(400, E[status], known);
      if (k.activation_limit !== null && k.usage >= k.activation_limit) return fail(400, E.limit, known);
      const [i] = (
        await c.query<Instance>(
          "insert into instances (license_key_id, name) values ($1, $2) returning id, name, created_at",
          [k.id, input.instance_name.slice(0, 255)],
        )
      ).rows;
      k.usage++;
      return {
        status: 200,
        body: { activated: true, error: null, license_key: licenseKey(k), instance: instance(i), meta: meta(k) },
      };
    });
  }

  const [k] = await q<Key>(KEY_SQL, [input.license_key]);
  if (!k) return fail(404, E.notFound);
  if (blocked(k)) return fail(400, E.blocked);
  await seen(k);

  if (action === "validate") {
    const inst = input.instance_id ? await findInstance(k, input.instance_id) : null;
    if (input.instance_id && !inst) return fail(404, E.instanceNotFound);
    const status = effectiveStatus(k);
    const body = { license_key: licenseKey(k), instance: inst && instance(inst), meta: meta(k) };
    if (status === "disabled" || status === "expired") return fail(400, E[status], body);
    return { status: 200, body: { valid: true, error: null, ...body } };
  }

  const inst = await findInstance(k, input.instance_id);
  if (!inst) return fail(404, E.instanceNotFound);
  await q("delete from instances where id = $1", [inst.id]);
  k.usage--;
  return { status: 200, body: { deactivated: true, error: null, license_key: licenseKey(k), meta: meta(k) } };
}

// What an app gets for a validate request from Lemon Squeezy and from LemonKeys: the fields that differ.
export async function compareWithLemonSqueezy(licenseKey: string) {
  const theirs = await fetch("https://api.lemonsqueezy.com/v1/licenses/validate", {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({ license_key: licenseKey }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  const body = theirs && theirs.status !== 429 && theirs.status < 500 ? await theirs.json().catch(() => null) : null;
  if (!theirs || typeof body?.valid !== "boolean") throw new Error("Lemon Squeezy didn't answer. Try again in a minute.");
  const ours = await handleLicenseRequest("validate", { license_key: licenseKey }, false);
  return diffAnswers({ "HTTP status": theirs.status, ...body }, { "HTTP status": ours.status, ...ours.body });
}

async function findInstance(k: Key, id: string) {
  if (!UUID.test(id)) return null;
  const find = async () =>
    (await q<Instance>("select id, name, created_at from instances where id = $1 and license_key_id = $2", [id, k.id]))[0];
  let i = await find();
  const apiKey = k.test_mode ? k.ls_test_api_key : k.ls_api_key;
  if (!i && k.ls_id && apiKey) {
    // Running in parallel: the device may have activated on Lemon Squeezy after the last sync.
    await refreshInstances(k.tenant_id, decrypt(apiKey), k.ls_id, 4000).catch(() => {});
    i = await find();
    if (i) k.usage = (await q("select count(*)::int n from instances where license_key_id = $1", [k.id]))[0].n;
  }
  return i ?? null;
}
