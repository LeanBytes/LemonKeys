import Stripe from "stripe";
import { q } from "./db";

export const PLANS = {
  starter: { name: "Starter", keys: 1_000, eur: 5 },
  growth: { name: "Growth", keys: 10_000, eur: 20 },
  scale: { name: "Scale", keys: Infinity, eur: 100 },
} as const;
export type Plan = keyof typeof PLANS;
export const isPlan = (p: string): p is Plan => p in PLANS;
export const keysLabel = (n: number) => (n === Infinity ? "unlimited keys" : `${n.toLocaleString("en")} keys`);
// "€5 for 1,000 keys, €20 for 10,000 keys, €100 for unlimited keys"
export const PLAN_LINE = Object.values(PLANS)
  .map((p) => `€${p.eur} for ${keysLabel(p.keys)}`)
  .join(", ");
export const GRACE_DAYS = 14;

// No STRIPE_SECRET_KEY means self-hosted: no plans, no limits, no grace periods.
export const billingEnabled = !!process.env.STRIPE_SECRET_KEY;
const stripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!);
const ACTIVE = ["active", "trialing", "past_due"];

type Standing = { plan: string; plan_status: string | null };

export function capOf(t: Standing) {
  if (!billingEnabled) return Infinity;
  return ACTIVE.includes(t.plan_status ?? "") && isPlan(t.plan) ? PLANS[t.plan].keys : 0;
}

export async function keyCount(tenantId: string) {
  const [r] = await q<{ n: number }>("select count(*)::int n from license_keys where tenant_id = $1", [tenantId]);
  return r.n;
}

// Pay first: imports and new keys need an active plan with room for them.
export async function assertRoom(tenantId: string, adding: number) {
  if (!billingEnabled) return;
  const [t] = await q<Standing>("select plan, plan_status from tenants where id = $1", [tenantId]);
  const cap = capOf(t);
  if (cap === 0) throw new Error("Choose a plan first.");
  const total = (await keyCount(tenantId)) + adding;
  if (total > cap) {
    throw new Error(`That makes ${total.toLocaleString("en")} keys, your plan allows ${cap.toLocaleString("en")}. Upgrade first.`);
  }
}

// Unpaid or over the cap starts a grace period. When it ends, the License API rejects the tenant's keys.
export async function refreshStanding(tenantId: string) {
  if (!billingEnabled) return;
  const [t] = await q<Standing>("select plan, plan_status from tenants where id = $1", [tenantId]);
  const cap = capOf(t);
  const ok = cap > 0 && (await keyCount(tenantId)) <= cap;
  await q(
    ok
      ? "update tenants set grace_ends_at = null where id = $1"
      : `update tenants set grace_ends_at = coalesce(grace_ends_at, now() + interval '${GRACE_DAYS} days') where id = $1`,
    [tenantId],
  );
}

type Customer = { id: string; email: string; stripe_customer_id: string | null };

export async function checkoutUrl(t: Customer, plan: Plan, appUrl: string) {
  const s = stripe();
  const [price] = (await s.prices.list({ lookup_keys: [`lemonkeys_${plan}`], active: true, limit: 1 })).data;
  if (!price) throw new Error(`Stripe price lemonkeys_${plan} not found. Run npm run stripe:setup.`);
  const session = await s.checkout.sessions.create({
    mode: "subscription",
    managed_payments: { enabled: true }, // Stripe is merchant of record: VAT, invoices, receipts
    line_items: [{ price: price.id, quantity: 1 }],
    client_reference_id: t.id,
    ...(t.stripe_customer_id ? { customer: t.stripe_customer_id } : { customer_email: t.email }),
    subscription_data: { metadata: { tenant_id: t.id } },
    success_url: `${appUrl}/dashboard?msg=${encodeURIComponent("Thanks! Your plan is active.")}`,
    cancel_url: `${appUrl}/dashboard`,
  });
  return session.url!;
}

export async function portalUrl(customerId: string, appUrl: string) {
  return (await stripe().billingPortal.sessions.create({ customer: customerId, return_url: `${appUrl}/dashboard` })).url;
}

export async function handleBillingWebhook(raw: string, signature: string) {
  const s = stripe();
  const event = s.webhooks.constructEvent(raw, signature, process.env.STRIPE_WEBHOOK_SECRET ?? "");
  if (event.type === "checkout.session.completed" && typeof event.data.object.subscription === "string") {
    await syncSubscription(await s.subscriptions.retrieve(event.data.object.subscription));
  } else if (event.type.startsWith("customer.subscription.")) {
    await syncSubscription(event.data.object as Stripe.Subscription);
  }
}

async function syncSubscription(sub: Stripe.Subscription) {
  const tenantId = sub.metadata.tenant_id;
  if (!tenantId) return;
  const plan = sub.items.data[0]?.price.lookup_key?.replace("lemonkeys_", "") ?? "none";
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  // A late event for an old subscription must not overwrite a newer active one.
  await q(
    `update tenants set plan = $2, plan_status = $3, stripe_subscription_id = $4, stripe_customer_id = $5
     where id = $1 and (stripe_subscription_id is null or stripe_subscription_id = $4 or $3 = any($6))`,
    [tenantId, plan, sub.status, sub.id, customer, ACTIVE],
  );
  await refreshStanding(tenantId);
}
