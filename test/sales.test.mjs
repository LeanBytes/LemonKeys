// Selling through Stripe, Paddle, Polar and Dodo Payments against the dev database, with the providers' APIs simulated and
// their webhooks signed the way each provider signs them. Runs without the app.
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, test } from "node:test";
import Stripe from "stripe";

process.env.DATABASE_URL ??= "postgres://postgres:postgres@localhost:54322/postgres";
process.env.ENCRYPTION_KEY ??= "test";
// lib/ imports its siblings without an extension, as Next resolves them.
registerHooks({
  resolve: (spec, ctx, next) => next(ctx.parentURL?.endsWith(".ts") && /^\.\.?\/[^.]+$/.test(spec) ? `${spec}.ts` : spec, ctx),
});
const { claim, connect, connectionsOf, disconnect, handleWebhook, saleProducts } = await import("../lib/sales.ts");
const { pool, q } = await import("../lib/db.ts");
const { LINKED_TWICE, updateProducts } = await import("../lib/issuing.ts");
const { decrypt, encrypt } = await import("../lib/secrets.ts");

const APP = "https://lemonkeys.test";
const tenant = `test-${randomUUID()}`;
const hook = (p) => `${APP}/api/webhooks/${p}/${tenant}`;
const whsec = () => `whsec_${randomBytes(24).toString("base64")}`;

// The providers' APIs: "METHOD url" to a JSON body, or to a bare status.
const routes = new Map();
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  const key = `${init.method ?? "GET"} ${url}`;
  calls.push(key);
  const r = routes.get(key);
  if (r === undefined) return Response.json({ error: { detail: `no route for ${key}` } }, { status: 404 });
  return typeof r === "number" ? new Response(null, { status: r }) : Response.json(r);
};

const POLAR_PRODUCT = randomUUID();
const [CK1, CK2] = [randomUUID(), randomUUID()]; // Polar checkouts
const n = Math.floor(Math.random() * 1e9) + 2e9; // product IDs nobody else uses
await q("insert into tenants (id) values ($1)", [tenant]);
await q(
  `insert into products (tenant_id, store_id, product_id, product_name, variant_id, activation_limit, sale_ref)
   values ($1, $2, $2, 'Paddle app', $2, 3, 'pro_1'), ($1, $2, $2 + 1, 'Polar app', $2 + 1, 1, $3),
     ($1, $2, $2 + 2, 'Dodo app', $2 + 2, null, 'pdt_1'), ($1, $2, $2 + 3, 'Dodo sub', $2 + 3, 2, 'pdt_sub'),
     ($1, $2, $2 + 4, 'Stripe app', $2 + 4, 1, 'price_1')`,
  [tenant, n, POLAR_PRODUCT],
);
after(async () => {
  await q("delete from tenants where id = $1", [tenant]); // cascades to keys, products and connections
  await pool.end();
});
const keys = (product) =>
  q(
    `select k.source, k.source_ref, k.activation_limit, k.test_mode, k.disabled, k.status, k.payment_ref, k.subscription_ref,
       k.customer_email from license_keys k join products p on p.tenant_id = k.tenant_id and p.product_id = k.product_id
     where k.tenant_id = $1 and p.product_name = $2 order by k.id`,
    [tenant, product],
  );

// Each provider's signature, over the exact body.
const paddleHeaders = (secret, body, ts = Math.floor(Date.now() / 1000)) => ({
  "paddle-signature": `ts=${ts};h1=${createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex")}`,
});
const standardHeaders = (secret, body, ts = Math.floor(Date.now() / 1000)) => {
  const id = `msg_${randomUUID()}`;
  const mac = createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${id}.${ts}.${body}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": `v1,${mac}` };
};
const post = (provider, body, headers) =>
  handleWebhook(provider, tenant, new Request(hook(provider), { method: "POST", body, headers })).then((r) => r.status);
const secretOf = async (provider, test) =>
  decrypt((await q("select webhook_secret from sales_connections where tenant_id = $1 and provider = $2 and test_mode = $3", [tenant, provider, test]))[0].webhook_secret);

test("connecting replaces our old webhook with a new one and tells sandbox keys from live ones", async () => {
  const PADDLE = "https://sandbox-api.paddle.com";
  routes.set(`GET ${PADDLE}/notification-settings`, { data: [{ id: "ntfset_old", destination: hook("paddle") }, { id: "ntfset_other", destination: "https://x.test" }] });
  routes.set(`DELETE ${PADDLE}/notification-settings/ntfset_old`, 204);
  routes.set(`POST ${PADDLE}/notification-settings`, { data: { id: "ntfset_new", endpoint_secret_key: `pdl_ntfset_${randomUUID()}` } });
  routes.set(`GET ${PADDLE}/transactions?per_page=1&include=customer`, { data: [] });
  assert.equal(await connect(tenant, "paddle", "pdl_sdbx_apikey_1", "", APP), true);
  assert.ok(calls.includes(`DELETE ${PADDLE}/notification-settings/ntfset_old`));
  assert.ok(!calls.includes(`DELETE ${PADDLE}/notification-settings/ntfset_other`)); // someone else's webhook stays

  // A Polar token works on one host only; the other answers 401.
  for (const [token, host] of [["polar_oat_sandbox", "https://sandbox-api.polar.sh/v1"], ["polar_oat_live", "https://api.polar.sh/v1"]]) {
    const other = host.includes("sandbox") ? "https://api.polar.sh/v1" : "https://sandbox-api.polar.sh/v1";
    routes.set(`GET ${other}/webhooks/endpoints?limit=1`, 401);
    routes.set(`GET ${host}/webhooks/endpoints?limit=1`, { items: [] });
    routes.set(`GET ${host}/webhooks/endpoints?limit=100`, { items: [] });
    routes.set(`POST ${host}/webhooks/endpoints`, { id: randomUUID(), secret: whsec() });
    assert.equal(await connect(tenant, "polar", token, "", APP), host.includes("sandbox"));
  }

  const DODO = "https://live.dodopayments.com";
  routes.set(`GET ${DODO}/webhooks?limit=100`, { data: [] });
  routes.set(`POST ${DODO}/webhooks`, { id: "whk_1" });
  routes.set(`GET ${DODO}/webhooks/whk_1/secret`, { secret: whsec() });
  assert.equal(await connect(tenant, "dodo", "dodo_live_1", "", APP), false);

  const conns = await connectionsOf(tenant);
  assert.deepEqual(
    conns.map((c) => [c.provider, c.test_mode, c.webhook_id && "id"]),
    [["dodo", false, "id"], ["paddle", true, "id"], ["polar", false, "id"], ["polar", true, "id"]],
  );
  assert.equal(decrypt(conns[1].api_key), "pdl_sdbx_apikey_1");
  await assert.rejects(connect(tenant, "polar", "x", "", "http://localhost:3000"), /need a public https APP_URL/);
});

const paddleTransaction = (id, origin, subscription_id = null) =>
  routes.set(`GET https://sandbox-api.paddle.com/transactions/${id}?include=customer`, {
    data: {
      id, origin, status: "completed", subscription_id, customer: { email: "jane@example.com", name: "Jane" },
      items: [{ price: { id: "pri_1", product_id: "pro_1" }, quantity: 2 }],
    },
  });

test("Paddle: a completed checkout issues one key per line, once; renewals issue none", async () => {
  paddleTransaction("txn_1", "web");
  paddleTransaction("txn_2", "subscription_recurring", "sub_p");
  const secret = await secretOf("paddle", true);
  const completed = (id) => JSON.stringify({ event_type: "transaction.completed", data: { id } });
  assert.equal(await post("paddle", completed("txn_1"), paddleHeaders(secret, completed("txn_1"))), 200);
  assert.equal(await post("paddle", completed("txn_1"), paddleHeaders(secret, completed("txn_1"))), 200); // a retry
  assert.equal(await post("paddle", completed("txn_2"), paddleHeaders(secret, completed("txn_2"))), 200);
  assert.deepEqual(await keys("Paddle app"), [
    {
      source: "paddle", source_ref: "paddle:txn_1:pri_1", activation_limit: 6, test_mode: true, disabled: false, status: "inactive",
      payment_ref: "txn_1", subscription_ref: null, customer_email: "jane@example.com",
    },
  ]);
  // The success page gets the same key.
  const page = await claim({ id: tenant }, { transaction_id: "txn_1" });
  assert.deepEqual(page.keys.map((k) => k.source_ref), ["paddle:txn_1:pri_1"]);
});

test("webhooks with a wrong signature or an old timestamp change nothing", async () => {
  const body = JSON.stringify({ event_type: "transaction.completed", data: { id: "txn_1" } });
  assert.equal(await post("paddle", body, paddleHeaders("wrong", body)), 400);
  assert.equal(await post("paddle", body, paddleHeaders(await secretOf("paddle", true), body, 1_700_000_000)), 400);
  assert.equal(await post("polar", body, standardHeaders(whsec(), body)), 400);
  assert.equal(await post("stripe", body, {}), 404); // not connected
  assert.equal(await post("gumroad", body, {}), 404);
});

test("Paddle: a full refund disables the key, a partial one doesn't", async () => {
  const secret = await secretOf("paddle", true);
  const adjustment = (type) =>
    JSON.stringify({ event_type: "adjustment.updated", data: { action: "refund", status: "approved", type, transaction_id: "txn_1" } });
  await post("paddle", adjustment("partial"), paddleHeaders(secret, adjustment("partial")));
  assert.equal((await keys("Paddle app"))[0].disabled, false);
  await post("paddle", adjustment("full"), paddleHeaders(secret, adjustment("full")));
  assert.equal((await keys("Paddle app"))[0].disabled, true);
});

test("Paddle: a canceled subscription expires its key", async () => {
  paddleTransaction("txn_3", "web", "sub_p");
  const secret = await secretOf("paddle", true);
  const send = (event_type, id) => {
    const body = JSON.stringify({ event_type, data: { id } });
    return post("paddle", body, paddleHeaders(secret, body));
  };
  const key = async () => (await keys("Paddle app")).filter((k) => k.subscription_ref === "sub_p").map((k) => [k.payment_ref, k.status]);
  await send("transaction.completed", "txn_3");
  assert.deepEqual(await key(), [[null, "inactive"]]);
  await send("subscription.canceled", "sub_p");
  assert.deepEqual(await key(), [[null, "expired"]]);
});

test("Paddle: a key missing a permission, or a client-side token, is refused with what to fix", async () => {
  const LIVE = "https://api.paddle.com";
  const before = (await connectionsOf(tenant)).length;
  // Webhooks allowed, but no Customers read: Paddle refuses the transaction with its customer.
  routes.set(`GET ${LIVE}/transactions?per_page=1&include=customer`, 403);
  routes.set(`GET ${LIVE}/notification-settings`, { data: [] });
  routes.set(`POST ${LIVE}/notification-settings`, { data: { id: "ntfset_live", endpoint_secret_key: "pdl_ntfset_x" } });
  await assert.rejects(connect(tenant, "paddle", "pdl_live_apikey_2", "", APP), /^Error: Paddle refused the API key: give it Transactions and Customers read\.$/);
  assert.ok(!calls.includes(`POST ${LIVE}/notification-settings`)); // no webhook left behind for a key that can't sell
  // Transactions and Customers read, but "Notifications" write instead of "Notification settings" write.
  routes.set(`GET ${LIVE}/transactions?per_page=1&include=customer`, { data: [] });
  routes.set(`GET ${LIVE}/notification-settings`, 403);
  await assert.rejects(
    connect(tenant, "paddle", "pdl_live_apikey_2", "", APP),
    /^Error: Paddle refused the API key: give it Notification settings write \(not Notifications\)\.$/,
  );
  await assert.rejects(connect(tenant, "paddle", "live_7d279f61a3499fed520f7cd8c08", "", APP), /client-side token/);
  assert.equal((await connectionsOf(tenant)).length, before);
});

test("Polar: a live and a sandbox account share the URL; the verifying secret sets test mode", async () => {
  const order = (id, sub, reason = "subscription_create") => ({
    type: "order.paid",
    data: {
      id, paid: true, billing_reason: reason, product_id: POLAR_PRODUCT, seats: null, subscription_id: sub,
      customer: { email: "max@example.com", name: "Max" },
    },
  });
  const live = JSON.stringify(order("o-live", "s-live"));
  const sandbox = JSON.stringify(order("o-sandbox", "s-sandbox"));
  const renewal = JSON.stringify(order("o-renewal", "s-live", "subscription_cycle"));
  assert.equal(await post("polar", live, standardHeaders(await secretOf("polar", false), live)), 200);
  assert.equal(await post("polar", sandbox, standardHeaders(await secretOf("polar", true), sandbox)), 200);
  assert.equal(await post("polar", renewal, standardHeaders(await secretOf("polar", false), renewal)), 200);
  assert.deepEqual(
    (await keys("Polar app")).map((k) => [k.source_ref, k.test_mode, k.subscription_ref, k.payment_ref]),
    [[`polar:o-live:${POLAR_PRODUCT}`, false, "s-live", null], [`polar:o-sandbox:${POLAR_PRODUCT}`, true, "s-sandbox", null]],
  );
  const revoked = JSON.stringify({ type: "subscription.revoked", data: { id: "s-live" } });
  await post("polar", revoked, standardHeaders(await secretOf("polar", false), revoked));
  assert.deepEqual((await keys("Polar app")).map((k) => k.status), ["expired", "inactive"]);

  // One-time purchases: only a full refund disables the key.
  const send = async (body) => post("polar", JSON.stringify(body), standardHeaders(await secretOf("polar", false), JSON.stringify(body)));
  const disabled = async () => (await keys("Polar app")).filter((k) => k.payment_ref === "o-once").map((k) => k.disabled);
  await send(order("o-once", null, "purchase"));
  await send({ type: "order.refunded", data: { id: "o-once", status: "partially_refunded" } });
  assert.deepEqual(await disabled(), [false]);
  await send({ type: "order.refunded", data: { id: "o-once", status: "refunded" } });
  assert.deepEqual(await disabled(), [true]);

  // The success URL carries the checkout: its order, or "still processing" until there is one.
  const API = "https://sandbox-api.polar.sh/v1";
  routes.set(`GET ${API}/orders/?checkout_id=${CK1}`, { items: [order("o-sandbox", "s-sandbox").data] });
  routes.set(`GET ${API}/orders/?checkout_id=${CK2}`, { items: [] });
  routes.set(`GET ${API}/checkouts/${CK2}`, { status: "confirmed" });
  assert.equal((await claim({ id: tenant }, { checkout_id: CK1 })).keys.length, 1);
  assert.equal((await claim({ id: tenant }, { checkout_id: CK2 })).pending, true);
  assert.equal(await claim({ id: tenant }, { checkout_id: "../orders" }), null); // never into an API path
});

test("Dodo Payments: one-time payments and subscriptions get keys, refunds and cancellations follow", async () => {
  const secret = await secretOf("dodo", false);
  const send = (body) => post("dodo", JSON.stringify(body), standardHeaders(secret, JSON.stringify(body)));
  const customer = { email: "ana@example.com", name: "Ana" };
  const payment = { payment_id: "pay_1", status: "succeeded", subscription_id: null, charge_type: null, customer, product_cart: [{ product_id: "pdt_1", quantity: 1 }] };
  const subscription = { subscription_id: "sub_1", status: "active", product_id: "pdt_sub", quantity: 1, customer };
  await send({ type: "payment.succeeded", data: payment });
  await send({ type: "payment.succeeded", data: { ...payment, payment_id: "pay_2", subscription_id: "sub_1", charge_type: "new" } });
  await send({ type: "subscription.active", data: subscription });
  await send({ type: "subscription.active", data: subscription }); // active again after a pause
  assert.deepEqual((await keys("Dodo app")).map((k) => [k.source_ref, k.payment_ref]), [["dodo:pay_1:pdt_1", "pay_1"]]);
  assert.deepEqual((await keys("Dodo sub")).map((k) => [k.source_ref, k.subscription_ref]), [["dodo:sub_1:pdt_sub", "sub_1"]]);

  // The return URL: Dodo appends payment_id, or subscription_id for subscriptions.
  routes.set("GET https://live.dodopayments.com/payments/pay_1", payment);
  routes.set("GET https://live.dodopayments.com/subscriptions/sub_1", subscription);
  assert.equal((await claim({ id: tenant }, { payment_id: "pay_1", status: "succeeded" })).keys[0].product_name, "Dodo app");
  assert.equal((await claim({ id: tenant }, { subscription_id: "sub_1", status: "active" })).keys[0].product_name, "Dodo sub");
  assert.equal((await keys("Dodo app")).length + (await keys("Dodo sub")).length, 2);

  await send({ type: "refund.succeeded", data: { payment_id: "pay_1", is_partial: true } });
  assert.equal((await keys("Dodo app"))[0].disabled, false);
  await send({ type: "refund.succeeded", data: { payment_id: "pay_1", is_partial: false } });
  assert.equal((await keys("Dodo app"))[0].disabled, true);
  await send({ type: "subscription.cancelled", data: { subscription_id: "sub_1" } });
  assert.equal((await keys("Dodo sub"))[0].status, "expired");
});

test("Stripe: paid checkouts issue one key, once; refunds and ended subscriptions follow", async () => {
  const secret = whsec();
  await q("insert into sales_connections (tenant_id, provider, test_mode, api_key, webhook_secret) values ($1, 'stripe', false, $2, $3)", [
    tenant,
    encrypt("rk_live_1"),
    encrypt(secret),
  ]);
  const session = (id, fields) => ({
    id, payment_status: "paid", livemode: true, payment_intent: null, subscription: null,
    customer_details: { email: "kim@example.com", name: "Kim" },
    line_items: { data: [{ id: "li_1", price: { id: "price_1", product: "prod_1" }, quantity: 1 }] },
    ...fields,
  });
  const sessions = {
    cs_1: session("cs_1", { payment_intent: "pi_1" }),
    cs_2: session("cs_2", { subscription: "sub_9" }),
    cs_3: session("cs_3", { payment_intent: "pi_3", payment_status: "unpaid" }), // a bank transfer on its way
  };
  // Stripe's SDK doesn't go through fetch: answer in its place.
  Object.getPrototypeOf(new Stripe("rk_live_1").checkout.sessions).retrieve = async (id) => sessions[id];
  const send = (type, object, signedWith = secret) => {
    const body = JSON.stringify({ type, data: { object } });
    return post("stripe", body, { "stripe-signature": Stripe.webhooks.generateTestHeaderString({ payload: body, secret: signedWith }) });
  };
  assert.equal(await send("checkout.session.completed", { id: "cs_1" }, whsec()), 400); // signed by someone else
  for (const id of ["cs_1", "cs_1", "cs_2", "cs_3"]) assert.equal(await send("checkout.session.completed", { id }), 200); // cs_1: a retry
  const issued = async () => (await keys("Stripe app")).map((k) => [k.source_ref, k.payment_ref, k.subscription_ref]);
  assert.deepEqual(await issued(), [["cs_1:li_1", "pi_1", null], ["cs_2:li_1", null, "sub_9"]]);
  sessions.cs_3.payment_status = "paid";
  await send("checkout.session.async_payment_succeeded", { id: "cs_3" });
  assert.deepEqual((await issued())[2], ["cs_3:li_1", "pi_3", null]);

  await send("charge.refunded", { refunded: true, payment_intent: "pi_1" });
  await send("charge.refunded", { refunded: false, payment_intent: "pi_3" }); // a partial refund
  await send("customer.subscription.deleted", { id: "sub_9" });
  assert.deepEqual((await keys("Stripe app")).map((k) => [k.disabled, k.status]), [[true, "inactive"], [false, "expired"], [false, "inactive"]]);
});

test("disconnecting removes our webhook at the provider", async () => {
  const [c] = (await connectionsOf(tenant)).filter((c) => c.provider === "paddle");
  routes.set("DELETE https://sandbox-api.paddle.com/notification-settings/ntfset_new", 204);
  await disconnect(tenant, c.id);
  assert.ok(calls.includes("DELETE https://sandbox-api.paddle.com/notification-settings/ntfset_new"));
  assert.equal((await connectionsOf(tenant)).some((c) => c.provider === "paddle"), false);
});

test("a stored key that no longer decrypts blocks neither the dashboard nor disconnecting", async () => {
  await q("update sales_connections set api_key = 'broken' where tenant_id = $1 and provider = 'dodo'", [tenant]);
  const dodo = async () => (await connectionsOf(tenant)).filter((c) => c.provider === "dodo");
  const [c] = await dodo();
  assert.deepEqual(await saleProducts([c]), [null]);
  assert.equal(await claim({ id: tenant }, { payment_id: "pay_1" }), null);
  await disconnect(tenant, c.id);
  assert.deepEqual(await dodo(), []);
});

test("Products: one save sets every row, and a product at a provider sells one product only", async () => {
  const seller = `test-${randomUUID()}`;
  await q("insert into tenants (id) values ($1)", [seller]);
  try {
    const [a, b] = await q(
      `insert into products (tenant_id, store_id, product_id, product_name, variant_id, sale_ref)
       values ($1, $2, $2, 'Old store app', $2, 'pro_app'), ($1, $2 + 1, $2 + 1, 'New store app', $2 + 1, null) returning id`,
      [seller, n + 10],
    );
    const rows = () =>
      q("select product_name, activation_limit, expires_after_days, sale_ref from products where tenant_id = $1 order by id", [seller]);
    // Moving the link to the other row in the same save is fine, and every row's fields are saved.
    await updateProducts(seller, [
      { id: a.id, activation_limit: 2, expires_after_days: null, sale_ref: null },
      { id: b.id, activation_limit: 3, expires_after_days: 365, sale_ref: "pro_app" },
    ]);
    assert.deepEqual(await rows(), [
      { product_name: "Old store app", activation_limit: 2, expires_after_days: null, sale_ref: null },
      { product_name: "New store app", activation_limit: 3, expires_after_days: 365, sale_ref: "pro_app" },
    ]);
    // Both rows sold as the same product: a purchase gets one key, so the save is refused as a whole.
    await assert.rejects(
      updateProducts(seller, [
        { id: a.id, activation_limit: 5, expires_after_days: null, sale_ref: "pro_app" },
        { id: b.id, activation_limit: 3, expires_after_days: 365, sale_ref: "pro_app" },
      ]),
      { message: LINKED_TWICE },
    );
    // Also when the row that has the link isn't part of the save.
    await assert.rejects(updateProducts(seller, [{ id: a.id, activation_limit: 5, expires_after_days: null, sale_ref: "pro_app" }]), {
      message: LINKED_TWICE,
    });
    assert.equal((await rows())[0].activation_limit, 2);
  } finally {
    await q("delete from tenants where id = $1", [seller]);
  }
});
