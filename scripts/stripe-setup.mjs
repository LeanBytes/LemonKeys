// Creates the three LemonKeys plans in Stripe (idempotent). Prices must match PLANS in lib/billing.ts.
//   STRIPE_SECRET_KEY=sk_test_… npm run stripe:setup
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const PLANS = [
  ["starter", "LemonKeys Starter", 500, "Up to 1,000 license keys"],
  ["growth", "LemonKeys Growth", 2000, "Up to 10,000 license keys"],
  ["scale", "LemonKeys Scale", 10000, "Unlimited license keys"],
];

for (const [id, name, cents, description] of PLANS) {
  const lookup_key = `lemonkeys_${id}`;
  if ((await stripe.prices.list({ lookup_keys: [lookup_key], limit: 1 })).data.length) {
    console.log(`${lookup_key} exists`);
    continue;
  }
  // txcd_10103001 = SaaS, business use: eligible for Managed Payments
  const product = await stripe.products.create({ name, description, tax_code: "txcd_10103001" });
  await stripe.prices.create({
    product: product.id,
    currency: "eur",
    unit_amount: cents,
    recurring: { interval: "month" },
    tax_behavior: "exclusive",
    lookup_key,
  });
  console.log(`created ${lookup_key}`);
}

console.log(`
Then in the Stripe Dashboard:
1. Settings > Managed Payments: activate it.
2. Settings > Billing > Customer portal: allow switching between the three LemonKeys prices.
3. Developers > Webhooks: endpoint <APP_URL>/api/webhooks/billing for checkout.session.completed and
   customer.subscription.created/updated/deleted; put its signing secret in STRIPE_WEBHOOK_SECRET.`);
