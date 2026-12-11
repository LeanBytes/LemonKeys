import Stripe from "stripe";
import { q } from "./db";
import { sendMail } from "./mail";
import { fittingPlan, GRACE_END, isPlan, keysLabel, type Plan, PLANS, trialEnds, VALID_KEY } from "./plans";

export * from "./plans";

// No STRIPE_SECRET_KEY means self-hosted: no plans, no limits, no trial or grace periods.
export const billingEnabled = !!process.env.STRIPE_SECRET_KEY;
const stripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!);
const ACTIVE = ["active", "trialing", "past_due"];

type Standing = { plan: string; plan_status: string | null };
type Account = Standing & {
  id: string;
  email: string | null;
  created_at: Date;
  grace_ends_at: Date | null;
  stripe_subscription_id: string | null;
};

export function capOf(t: Standing) {
  if (!billingEnabled) return Infinity;
  return ACTIVE.includes(t.plan_status ?? "") && isPlan(t.plan) ? PLANS[t.plan].keys : 0;
}

export async function keyCount(tenantId: string) {
  const [r] = await q<{ n: number }>(`select count(*)::int n from license_keys where tenant_id = $1 and ${VALID_KEY}`, [tenantId]);
  return r.n;
}

// Importing and creating keys need a paid plan or the trial. A plan's size never blocks: refreshStanding moves sellers up.
export async function assertPlan(tenantId: string) {
  if (!billingEnabled) return;
  const [t] = await q<Standing & { created_at: Date }>("select plan, plan_status, created_at from tenants where id = $1", [tenantId]);
  if (capOf(t) === 0 && trialEnds(t) <= new Date()) throw new Error("Choose a plan first.");
}

// Runs whenever keys or the plan change.
// Paid plan: keys always validate. Valid keys beyond the plan move the seller up a plan, billed from the next renewal.
// No paid plan: keys validate through the trial and GRACE_DAYS after it, or after the plan ended. Then the License API
// rejects them. The seller gets one email when that countdown starts.
export async function refreshStanding(tenantId: string) {
  if (!billingEnabled) return;
  const [t] = await q<Account>(
    "select id, email, plan, plan_status, created_at, grace_ends_at, stripe_subscription_id from tenants where id = $1",
    [tenantId],
  );
  const cap = capOf(t);
  const n = await keyCount(tenantId);
  if (cap > 0) {
    if (t.grace_ends_at) await q("update tenants set grace_ends_at = null where id = $1", [tenantId]);
    if (n > cap) await moveUp(t, n).catch((e: Error) => console.error(`Moving ${tenantId} up a plan failed: ${e.message}`));
    return;
  }
  if (t.grace_ends_at || n === 0) return;
  const [g] = await q<{ grace_ends_at: Date }>(
    `update tenants set grace_ends_at = ${GRACE_END} where id = $1 and grace_ends_at is null returning grace_ends_at`,
    [tenantId],
  );
  if (g) {
    await tell(
      t.email,
      "LemonKeys: pick a plan to keep your license checks working",
      `Your LemonKeys account has no paid plan. Your keys keep validating until ${date(g.grace_ends_at)}. After that, license checks for your keys fail until you pick a plan:\n\n${process.env.APP_URL}/dashboard`,
    );
  }
}

// The bigger plan applies at once and its price from the next renewal (no proration). Above the largest plan nothing moves:
// the keys keep validating and the price is agreed individually.
async function moveUp(t: Account, n: number) {
  const next = fittingPlan(n);
  if (!next || !t.stripe_subscription_id) return;
  const s = stripe();
  const [price] = (await s.prices.list({ lookup_keys: [`lemonkeys_${next}`], active: true, limit: 1 })).data;
  if (!price) throw new Error(`Stripe price lemonkeys_${next} not found`);
  const sub = await s.subscriptions.retrieve(t.stripe_subscription_id);
  await s.subscriptions.update(sub.id, { items: [{ id: sub.items.data[0].id, price: price.id }], proration_behavior: "none" });
  await q("update tenants set plan = $2 where id = $1", [t.id, next]);
  const p = PLANS[next];
  await tell(
    t.email,
    `LemonKeys: your plan is now ${p.name}`,
    `You have ${n.toLocaleString("en")} valid keys, more than ${isPlan(t.plan) ? PLANS[t.plan].name : "your plan"} holds. Your plan is now ${p.name}, for up to ${keysLabel(p.keys)}: €${p.eur} a month from your next renewal. Your keys keep working.\n\n${process.env.APP_URL}/dashboard`,
  );
}

const date = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

// Account emails go to the seller's login address. Without SMTP_URL they are skipped; the dashboard shows the same notice.
async function tell(to: string | null, subject: string, text: string) {
  if (to) await sendMail({ to, subject, text }).catch((e: Error) => console.error(`Account email failed: ${e.message}`));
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
