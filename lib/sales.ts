// New keys from the seller's own payment provider. Connecting registers a webhook there: paid first purchases get keys,
// full refunds of one-time purchases disable them, ended subscriptions expire them. Providers differ in how they sign
// webhooks and describe a purchase; each adapter below turns its provider's into the same Order, the rest is shared.
import { createHmac, timingSafeEqual } from "node:crypto";
import Stripe from "stripe";
import type { Tenant } from "./auth";
import { refreshStanding } from "./billing";
import { q } from "./db";
import { emailKey, issueKey, type IssuedKey, type Product } from "./issuing";
import { decrypt, encrypt } from "./secrets";

export const PROVIDERS = { stripe: "Stripe", paddle: "Paddle", polar: "Polar", dodo: "Dodo Payments" } as const;
export type Provider = keyof typeof PROVIDERS;
export const isProvider = (p: string): p is Provider => Object.hasOwn(PROVIDERS, p);

export type Connection = {
  id: number;
  tenant_id: string;
  provider: Provider;
  test_mode: boolean;
  api_key: string; // encrypted
  webhook_secret: string; // encrypted
  webhook_id: string | null;
};

type Conn = { key: string; test: boolean };

// A purchase, the same for every provider.
type Order = {
  ref: string; // what its keys are idempotent on, with the line's id
  paid: boolean;
  testMode: boolean;
  email: string;
  name: string;
  payment: string | null; // the ID full refunds name; null for subscriptions, which end via cancellation
  subscription: string | null;
  lines: { id: string; refs: string[]; quantity: number }[]; // refs: the IDs a product can be linked by
};
const PENDING: Order = { ref: "", paid: false, testMode: false, email: "", name: "", payment: null, subscription: null, lines: [] };

type Event = { kind: "order"; order: Order } | { kind: "refund" | "ended"; id: string } | null;
type Params = Record<string, string | string[] | undefined>;

type Adapter = {
  // Checks the key, replaces any webhook of ours with a fresh one, and tells a test-mode or sandbox key from a live one.
  connect(key: string, url: string, secret?: string): Promise<{ test: boolean; webhookId: string | null; secret: string }>;
  disconnect(c: Conn, webhookId: string): Promise<unknown>;
  verify(raw: string, h: Headers, secret: string): boolean;
  event(c: Conn, body: any): Promise<Event>;
  claim(c: Conn, p: Params): Promise<Order | null>; // the order behind the success page's URL, if it names one of ours
  products(c: Conn): Promise<{ id: string; name: string }[]>;
  success: string; // what the success URL needs to carry the order to the claim page
};

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : (x?.id ?? null));
// IDs from the success page's URL go into API paths, so each must have its provider's format: no dots, no slashes.
const param = (p: Params, name: string, format: RegExp) => {
  const v = p[name];
  return typeof v === "string" && v.length <= 100 && format.test(v) ? v : null;
};
const fresh = (ts: string) => Math.abs(Date.now() / 1000 - Number(ts)) <= 300; // rejects replays older than 5 minutes
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

// Standard Webhooks (Polar, Dodo Payments): base64 HMAC-SHA256 of "id.timestamp.body", keyed with the base64 after whsec_.
function standardWebhook(raw: string, h: Headers, secret: string) {
  const [id, ts, sigs] = ["webhook-id", "webhook-timestamp", "webhook-signature"].map((n) => h.get(n) ?? "");
  if (!fresh(ts)) return false;
  const mac = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64"))
    .update(`${id}.${ts}.${raw}`)
    .digest();
  return sigs.split(" ").some((s) => s.startsWith("v1,") && same(Buffer.from(s.slice(3), "base64"), mac));
}

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// A JSON API with a live and a sandbox host and bearer keys.
function jsonApi(name: string, live: string, sandbox: string) {
  const call = async (c: Conn, path: string, method = "GET", body?: unknown) => {
    const res = await fetch((c.test ? sandbox : live) + path, {
      method,
      headers: { authorization: `Bearer ${c.key}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      const detail = e.error?.detail ?? e.detail ?? e.message ?? res.statusText;
      throw new ApiError(res.status, `${name} answered ${res.status}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 300));
    }
    return res.status === 204 ? null : res.json();
  };
  // For keys that don't say which host they belong to: the one that accepts them. `wrongHost`: what the other one answers.
  const detect = async (key: string, probe: string, wrongHost: number[]) => {
    try {
      await call({ key, test: false }, probe);
      return false;
    } catch (e) {
      if (!wrongHost.includes((e as ApiError).status)) throw e;
    }
    await call({ key, test: true }, probe);
    return true;
  };
  return { call, detect };
}

// ---------------------------------------------------------------------------------------------------------------------

const STRIPE_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.deleted",
  "charge.refunded",
];

async function stripeOrder(c: Conn, id: string): Promise<Order> {
  const s = await new Stripe(c.key).checkout.sessions.retrieve(id, { expand: ["line_items"] });
  return {
    ref: s.id, // `cs_…:li_…`, as before there were other providers
    paid: s.payment_status !== "unpaid",
    testMode: !s.livemode,
    email: s.customer_details?.email ?? "",
    name: s.customer_details?.name ?? "",
    payment: idOf(s.payment_intent), // none in subscription mode
    subscription: idOf(s.subscription),
    // ponytail: first 10 line items (Stripe's default page); enough for license purchases
    lines: (s.line_items?.data ?? []).flatMap((li) =>
      li.price ? [{ id: li.id, refs: [li.price.id, idOf(li.price.product)!], quantity: li.quantity ?? 1 }] : [],
    ),
  };
}

const stripe: Adapter = {
  async connect(key, url, secret) {
    if (!/^(sk|rk)_(live|test)_\w+$/.test(key)) throw new Error("Paste a Stripe restricted key (rk_…) or secret key (sk_…).");
    const s = new Stripe(key);
    await s.checkout.sessions.list({ limit: 1 }); // fails fast on a wrong key or a missing permission
    const test = key.includes("_test_");
    if (secret) return { test, webhookId: null, secret }; // from `stripe listen`, which forwards to a local instance
    // Stripe shows an endpoint secret only once, so replace an existing endpoint instead of reusing it.
    for (const ep of (await s.webhookEndpoints.list({ limit: 100 })).data) {
      if (ep.url === url) await s.webhookEndpoints.del(ep.id);
    }
    const ep = await s.webhookEndpoints.create({ url, enabled_events: STRIPE_EVENTS });
    return { test, webhookId: ep.id, secret: ep.secret! };
  },
  disconnect: (c, id) => new Stripe(c.key).webhookEndpoints.del(id),
  verify(raw, h, secret) {
    try {
      Stripe.webhooks.constructEvent(raw, h.get("stripe-signature") ?? "", secret);
      return true;
    } catch {
      return false;
    }
  },
  async event(c, e) {
    const o = e.data.object;
    switch (e.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        return { kind: "order", order: await stripeOrder(c, o.id) };
      case "customer.subscription.deleted":
        return { kind: "ended", id: o.id };
      case "charge.refunded":
        return o.refunded && o.payment_intent ? { kind: "refund", id: idOf(o.payment_intent)! } : null;
    }
    return null;
  },
  async claim(c, p) {
    const id = param(p, "session_id", /^cs_\w+$/);
    return id ? stripeOrder(c, id) : null;
  },
  // ponytail: first 100 active products; paginate if a store sells more
  products: async (c) =>
    (await new Stripe(c.key).products.list({ active: true, limit: 100 }, { timeout: 4000, maxNetworkRetries: 0 })).data.map(
      ({ id, name }) => ({ id, name }),
    ),
  success: "?session_id={CHECKOUT_SESSION_ID}",
};

// ---------------------------------------------------------------------------------------------------------------------

const PADDLE_EVENTS = ["transaction.completed", "adjustment.created", "adjustment.updated", "subscription.canceled"];
const paddleApi = jsonApi("Paddle", "https://api.paddle.com", "https://sandbox-api.paddle.com");

// Renewals and plan changes are transactions too; only a checkout or an API sale is a new purchase. The webhook leaves out
// the buyer's email, so both it and the success page fetch the transaction.
async function paddleOrder(c: Conn, id: string): Promise<Order | null> {
  const { data: t } = await paddleApi.call(c, `/transactions/${id}?include=customer`);
  if (t.origin !== "web" && t.origin !== "api") return null;
  return {
    ref: `paddle:${t.id}`,
    paid: t.status === "completed", // "paid" can still lack its subscription_id
    testMode: c.test,
    email: t.customer?.email ?? "",
    name: t.customer?.name ?? "",
    payment: t.subscription_id ? null : t.id,
    subscription: t.subscription_id ?? null,
    lines: (t.items ?? []).map((i: any) => ({ id: i.price.id, refs: [i.price.id, i.price.product_id], quantity: i.quantity ?? 1 })),
  };
}

const paddle: Adapter = {
  async connect(key, url) {
    // Paddle.js tokens are made on the same dashboard page as API keys.
    if (/^(live|test)_/.test(key)) throw new Error("That's a client-side token. Paste a Paddle API key (pdl_…).");
    // Paddle's 403 doesn't say which permission is missing: each call names its own.
    const needs = (permission: string) => (e: unknown) => {
      throw (e as ApiError).status === 403 ? new Error(`Paddle refused the API key: give it ${permission}.`) : e;
    };
    // Keys since May 2025 name their environment; older ones get 403 from the other one's API root.
    const test = key.startsWith("pdl_sdbx_") || (!key.startsWith("pdl_live_") && (await paddleApi.detect(key, "/", [401, 403])));
    const c = { key, test };
    // A sale reads the transaction and its customer: a key that can't fails here, not at the first purchase.
    await paddleApi.call(c, "/transactions?per_page=1&include=customer").catch(needs("Transactions and Customers read"));
    // Paddle lists "Notifications" right below "Notification settings": a different permission.
    const settings = needs("Notification settings write (not Notifications)");
    for (const s of (await paddleApi.call(c, "/notification-settings").catch(settings)).data) {
      if (s.destination === url) await paddleApi.call(c, `/notification-settings/${s.id}`, "DELETE").catch(settings);
    }
    const { data } = await paddleApi
      .call(c, "/notification-settings", "POST", {
        description: "LemonKeys",
        destination: url,
        type: "url",
        subscribed_events: PADDLE_EVENTS,
        api_version: 1,
        include_sensitive_fields: false,
      })
      .catch(settings);
    return { test, webhookId: data.id, secret: data.endpoint_secret_key };
  },
  disconnect: (c, id) => paddleApi.call(c, `/notification-settings/${id}`, "DELETE"),
  // Paddle-Signature: ts=…;h1=… with a hex HMAC-SHA256 of "ts:body"; several h1 while a secret rotates.
  verify(raw, h, secret) {
    const parts = (h.get("paddle-signature") ?? "").split(";").map((p) => p.split("="));
    const ts = parts.find(([k]) => k === "ts")?.[1] ?? "";
    if (!fresh(ts)) return false;
    const mac = createHmac("sha256", secret).update(`${ts}:${raw}`).digest();
    return parts.some(([k, v]) => k === "h1" && same(Buffer.from(v ?? "", "hex"), mac));
  },
  async event(c, e) {
    const d = e.data;
    if (e.event_type === "transaction.completed") {
      const order = await paddleOrder(c, d.id);
      return order && { kind: "order", order };
    }
    if (e.event_type === "subscription.canceled") return { kind: "ended", id: d.id };
    if (e.event_type.startsWith("adjustment.") && d.action === "refund" && d.status === "approved" && d.type === "full") {
      return { kind: "refund", id: d.transaction_id };
    }
    return null;
  },
  async claim(c, p) {
    const id = param(p, "transaction_id", /^txn_\w+$/);
    return id ? paddleOrder(c, id) : null;
  },
  // ponytail: first 200 active products; paginate if a store sells more
  products: async (c) => (await paddleApi.call(c, "/products?status=active&per_page=200")).data.map(({ id, name }: any) => ({ id, name })),
  success: "?transaction_id=", // Paddle adds nothing to a success URL: the seller's checkout.completed callback appends it
};

// ---------------------------------------------------------------------------------------------------------------------

const POLAR_EVENTS = ["order.paid", "order.refunded", "subscription.revoked"];
const polarApi = jsonApi("Polar", "https://api.polar.sh/v1", "https://sandbox-api.polar.sh/v1");

// Renewals and plan changes are orders too; only a one-time purchase or a new subscription gets keys.
const polarOrder = (o: any, c: Conn): Order | null =>
  o.billing_reason !== "purchase" && o.billing_reason !== "subscription_create"
    ? null
    : {
        ref: `polar:${o.id}`,
        paid: o.paid,
        testMode: c.test,
        email: o.customer?.email ?? "",
        name: o.customer?.name ?? "",
        payment: o.subscription_id ? null : o.id,
        subscription: o.subscription_id ?? null,
        lines: o.product_id ? [{ id: o.product_id, refs: [o.product_id], quantity: o.seats ?? 1 }] : [],
      };

const polar: Adapter = {
  async connect(key, url) {
    // Tokens don't name their environment. The other one answers 401; a missing scope is a 403 to show.
    const c = { key, test: await polarApi.detect(key, "/webhooks/endpoints?limit=1", [401]) };
    for (const ep of (await polarApi.call(c, "/webhooks/endpoints?limit=100")).items) {
      if (ep.url === url) await polarApi.call(c, `/webhooks/endpoints/${ep.id}`, "DELETE");
    }
    const ep = await polarApi.call(c, "/webhooks/endpoints", "POST", { url, format: "raw", events: POLAR_EVENTS, name: "LemonKeys" });
    return { test: c.test, webhookId: ep.id, secret: ep.secret };
  },
  disconnect: (c, id) => polarApi.call(c, `/webhooks/endpoints/${id}`, "DELETE"),
  verify: standardWebhook,
  async event(c, e) {
    const d = e.data;
    if (e.type === "order.paid") {
      const order = polarOrder(d, c);
      return order && { kind: "order", order };
    }
    if (e.type === "order.refunded" && d.status === "refunded") return { kind: "refund", id: d.id };
    if (e.type === "subscription.revoked") return { kind: "ended", id: d.id };
    return null;
  },
  // The success URL carries the checkout; its order follows once the payment clears.
  async claim(c, p) {
    const id = param(p, "checkout_id", /^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/);
    if (!id) return null;
    const [o] = (await polarApi.call(c, `/orders/?checkout_id=${id}`)).items;
    if (o) return polarOrder(o, c);
    const { status } = await polarApi.call(c, `/checkouts/${id}`);
    return status === "expired" || status === "failed" ? null : PENDING;
  },
  // ponytail: first 100 products; paginate if a store sells more
  products: async (c) =>
    (await polarApi.call(c, "/products/?is_archived=false&limit=100")).items.map(({ id, name }: any) => ({ id, name })),
  success: "?checkout_id={CHECKOUT_ID}",
};

// ---------------------------------------------------------------------------------------------------------------------

const DODO_EVENTS = ["payment.succeeded", "subscription.active", "subscription.cancelled", "subscription.expired", "refund.succeeded"];
const dodoApi = jsonApi("Dodo Payments", "https://live.dodopayments.com", "https://test.dodopayments.com");

// One-time purchases list their products on the payment; a subscription's product is on the subscription.
const dodoPayment = (p: any, c: Conn): Order => ({
  ref: `dodo:${p.payment_id}`,
  paid: p.status === "succeeded",
  testMode: c.test,
  email: p.customer?.email ?? "",
  name: p.customer?.name ?? "",
  payment: p.payment_id,
  subscription: null,
  lines: (p.product_cart ?? []).map((l: any) => ({ id: l.product_id, refs: [l.product_id], quantity: l.quantity ?? 1 })),
});
const dodoSubscription = (s: any, c: Conn): Order => ({
  ref: `dodo:${s.subscription_id}`, // active again after a pause: same keys
  paid: s.status === "active",
  testMode: c.test,
  email: s.customer?.email ?? "",
  name: s.customer?.name ?? "",
  payment: null,
  subscription: s.subscription_id,
  lines: [{ id: s.product_id, refs: [s.product_id], quantity: s.quantity ?? 1 }],
});

const dodo: Adapter = {
  async connect(key, url) {
    // Newer keys name their mode; /me answers any key on its own host.
    const test = key.startsWith("dodo_test_") || (!key.startsWith("dodo_live_") && (await dodoApi.detect(key, "/me", [401, 403])));
    const c = { key, test };
    for (const w of (await dodoApi.call(c, "/webhooks?limit=100")).data) {
      if (w.url === url) await dodoApi.call(c, `/webhooks/${w.id}`, "DELETE");
    }
    const w = await dodoApi.call(c, "/webhooks", "POST", { url, filter_types: DODO_EVENTS, description: "LemonKeys" });
    return { test: c.test, webhookId: w.id, secret: (await dodoApi.call(c, `/webhooks/${w.id}/secret`)).secret };
  },
  disconnect: (c, id) => dodoApi.call(c, `/webhooks/${id}`, "DELETE"),
  verify: standardWebhook,
  async event(c, e) {
    const d = e.data;
    switch (e.type) {
      case "payment.succeeded": // subscription payments get their keys from subscription.active
        return d.subscription_id || d.charge_type ? null : { kind: "order", order: dodoPayment(d, c) };
      case "subscription.active":
        return { kind: "order", order: dodoSubscription(d, c) };
      case "subscription.cancelled":
      case "subscription.expired":
        return { kind: "ended", id: d.subscription_id };
      case "refund.succeeded":
        return d.is_partial ? null : { kind: "refund", id: d.payment_id };
    }
    return null;
  },
  // Dodo appends payment_id to the return URL, or subscription_id for subscriptions.
  async claim(c, p) {
    let sub = param(p, "subscription_id", /^sub_\w+$/);
    const pay = param(p, "payment_id", /^pay_\w+$/);
    if (!sub && pay) {
      const x = await dodoApi.call(c, `/payments/${pay}`);
      if (!x.subscription_id) {
        return x.status === "succeeded" ? dodoPayment(x, c) : x.status === "failed" || x.status === "cancelled" ? null : PENDING;
      }
      sub = x.subscription_id as string;
    }
    if (!sub) return null;
    const s = await dodoApi.call(c, `/subscriptions/${sub}`);
    return s.status === "active" ? dodoSubscription(s, c) : s.status === "pending" ? PENDING : null;
  },
  // ponytail: first 100 products; paginate if a store sells more
  products: async (c) =>
    (await dodoApi.call(c, "/products?archived=false&page_size=100")).items.map((p: any) => ({ id: p.product_id, name: p.name ?? p.product_id })),
  success: "", // Dodo appends the IDs itself
};

const ADAPTERS: Record<Provider, Adapter> = { stripe, paddle, polar, dodo };

// ---------------------------------------------------------------------------------------------------------------------

// Async, so a stored key that no longer decrypts (ENCRYPTION_KEY changed) fails like a refused call: the dashboard still loads
// and Disconnect still works.
const open = async (c: Connection): Promise<Conn> => ({ key: decrypt(c.api_key), test: c.test_mode });

export const connectionsOf = (tenantId: string) =>
  q<Connection>("select * from sales_connections where tenant_id = $1 order by provider, test_mode", [tenantId]);

export const webhookUrl = (appUrl: string, provider: Provider, tenantId: string) => `${appUrl}/api/webhooks/${provider}/${tenantId}`;

// Where the provider sends buyers after paying, to see their key at once.
export const successUrl = (appUrl: string, c: Connection) => `${appUrl}/claim/${c.tenant_id}${ADAPTERS[c.provider].success}`;

// Returns whether the key belongs to a test-mode or sandbox account.
export async function connect(tenantId: string, provider: Provider, key: string, secret: string, appUrl: string) {
  const url = webhookUrl(appUrl, provider, tenantId);
  if (!secret && !url.startsWith("https://")) {
    throw new Error(
      provider === "stripe"
        ? "Stripe can't reach this instance. Run `stripe listen --forward-to …` and paste its signing secret."
        : `${PROVIDERS[provider]} can't reach this instance: webhooks need a public https APP_URL.`,
    );
  }
  const r = await ADAPTERS[provider].connect(key, url, secret || undefined);
  await q(
    `insert into sales_connections (tenant_id, provider, test_mode, api_key, webhook_secret, webhook_id) values ($1, $2, $3, $4, $5, $6)
     on conflict (tenant_id, provider, test_mode) do update
       set api_key = excluded.api_key, webhook_secret = excluded.webhook_secret, webhook_id = excluded.webhook_id`,
    [tenantId, provider, r.test, encrypt(key), encrypt(r.secret), r.webhookId],
  );
  return r.test;
}

// Removes our webhook at the provider too, so it doesn't keep failing there. Best effort: the key may be revoked by now.
export async function disconnect(tenantId: string, id: number) {
  const [c] = await q<Connection>("delete from sales_connections where tenant_id = $1 and id = $2 returning *", [tenantId, id]);
  const hook = c?.webhook_id;
  if (hook) await open(c).then((k) => ADAPTERS[c.provider].disconnect(k, hook)).catch(() => {});
  return c;
}

// The products in each connected account, for linking; null where the provider couldn't list them.
export const saleProducts = (conns: Connection[]) =>
  Promise.all(conns.map((c) => open(c).then((k) => ADAPTERS[c.provider].products(k)).catch(() => null)));

// Idempotent: the webhook, its retries and the buyer's success page may all fulfill the same order.
async function fulfill(t: Tenant, provider: Provider, o: Order) {
  if (!o.paid) return { pending: true, keys: [] as IssuedKey[], emailError: null };
  const keys: IssuedKey[] = [];
  let emailError: unknown = null;
  for (const line of o.lines) {
    const [p] = await q<Product>("select * from products where tenant_id = $1 and sale_ref = any($2)", [t.id, line.refs]);
    if (!p) continue;
    const [key] = await issueKey(p, {
      name: o.name,
      email: o.email,
      source: provider,
      quantity: line.quantity,
      ref: `${o.ref}:${line.id}`,
      subscription: o.subscription,
      payment: o.payment,
      testMode: o.testMode,
    });
    // Not emailed yet (new key, or an earlier send failed): try again on every webhook retry.
    if (o.email && !key.emailed_at && (await emailKey(key, t).catch((e) => void (emailError ??= e)))) key.emailed_at = new Date();
    keys.push(key);
  }
  if (keys.length) await refreshStanding(t.id);
  return { pending: false, keys, emailError };
}

export async function handleWebhook(provider: string, tenantId: string, req: Request) {
  if (!isProvider(provider)) return new Response("unknown provider", { status: 404 });
  const conns = await q<Connection>("select * from sales_connections where tenant_id = $1 and provider = $2", [tenantId, provider]);
  if (!conns.length) return new Response("not connected", { status: 404 });
  const raw = await req.text();
  const a = ADAPTERS[provider];
  // A live and a test-mode account post to the same URL; the secret that verifies tells them apart.
  const c = conns.find((c) => a.verify(raw, req.headers, decrypt(c.webhook_secret)));
  if (!c) return new Response("invalid signature", { status: 400 });
  const e = await a.event(await open(c), JSON.parse(raw));
  if (e?.kind === "order") {
    const [t] = await q<Tenant>("select * from tenants where id = $1", [tenantId]);
    const { emailError } = await fulfill(t, provider, e.order);
    if (emailError) throw emailError; // 500, so the provider retries and the email is sent again
  } else if (e?.kind === "refund") {
    await q("update license_keys set disabled = true, updated_at = now() where tenant_id = $1 and payment_ref = $2", [tenantId, e.id]);
  } else if (e?.kind === "ended") {
    // Subscription keys end with the subscription, like on Lemon Squeezy.
    await q("update license_keys set status = 'expired', updated_at = now() where tenant_id = $1 and subscription_ref = $2", [
      tenantId,
      e.id,
    ]);
  }
  return new Response("ok");
}

// The buyer's success page. null when no connected account knows the order in the URL.
export async function claim(t: Tenant, p: Params) {
  for (const c of await connectionsOf(t.id)) {
    const o = await open(c).then((k) => ADAPTERS[c.provider].claim(k, p)).catch(() => null);
    if (o) return fulfill(t, c.provider, o);
  }
  return null;
}
