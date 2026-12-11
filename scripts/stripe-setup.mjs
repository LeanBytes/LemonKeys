// Creates the three LemonKeys plans in Stripe (idempotent). Prices must match PLANS in lib/billing.ts.
//   STRIPE_SECRET_KEY=sk_test_… npm run stripe:setup
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const PLANS = [
  ["starter", "LemonKeys Starter", 900, "Up to 1,000 valid license keys"],
  ["growth", "LemonKeys Growth", 2900, "Up to 10,000 valid license keys"],
  ["scale", "LemonKeys Scale", 9900, "Up to 50,000 valid license keys"],
];

for (const [id, name, cents, description] of PLANS) {
  const lookup_key = `lemonkeys_${id}`;
  const [old] = (await stripe.prices.list({ lookup_keys: [lookup_key], limit: 1 })).data;
  if (old?.unit_amount === cents) {
    console.log(`${lookup_key} exists`);
    continue;
  }
  // An old amount: a new price on the same product takes over the lookup key, and the old one is archived.
  // txcd_10103001 = SaaS, business use: eligible for Managed Payments
  const product = old
    ? await stripe.products.update(old.product, { name, description })
    : await stripe.products.create({ name, description, tax_code: "txcd_10103001" });
  await stripe.prices.create({
    product: product.id,
    currency: "eur",
    unit_amount: cents,
    recurring: { interval: "month" },
    tax_behavior: "exclusive",
    lookup_key,
    transfer_lookup_key: !!old,
  });
  if (old) await stripe.prices.update(old.id, { active: false });
  console.log(`${old ? "updated" : "created"} ${lookup_key}`);
}

console.log(`
Then in the Stripe Dashboard:
1. Settings > Managed Payments: activate it.
2. Settings > Billing > Customer portal: allow switching between the three LemonKeys prices.
3. Developers > Webhooks: endpoint <APP_URL>/api/webhooks/billing for checkout.session.completed and
   customer.subscription.created/updated/deleted; put its signing secret in STRIPE_WEBHOOK_SECRET.`);
