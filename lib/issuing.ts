// Issues new license keys after Lemon Squeezy: from the seller's own Stripe (Managed Payments) checkouts,
// or by hand. New keys reuse the product's Lemon Squeezy IDs, so existing `meta.product_id` checks pass.
import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import type { Tenant } from "./auth";
import { refreshStanding } from "./billing";
import { q } from "./db";
import { sendMail } from "./mail";
import { decrypt, encrypt } from "./secrets";

export type Product = {
  id: number;
  tenant_id: string;
  store_id: number;
  product_id: number;
  product_name: string;
  variant_id: number;
  variant_name: string;
  activation_limit: number | null;
  expires_after_days: number | null;
  stripe_ref: string | null;
};

export type IssuedKey = {
  id: number;
  key: string;
  product_name: string;
  variant_name: string;
  activation_limit: number | null;
  expires_at: Date | null;
  customer_name: string;
  customer_email: string;
  emailed_at: Date | null;
};

// Sellers write their own key email; these are the defaults and the placeholders they can use.
export const EMAIL_PLACEHOLDERS = [
  "product_name",
  "variant_name",
  "license_key",
  "activation_limit",
  "expires_at",
  "customer_name",
  "customer_email",
  "store_name",
] as const;
export const DEFAULT_SUBJECT = "Your license key for {{product_name}}";
export const DEFAULT_BODY = `Thanks for buying {{product_name}}!

Your license key:
{{license_key}}

Edition: {{variant_name}}
Activations: {{activation_limit}}
Valid until: {{expires_at}}

Keep this email: you need the key to activate {{product_name}}.

{{store_name}}`;

const render = (template: string, vars: Record<string, string>) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => vars[name] ?? match);

const STRIPE_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.deleted",
  "charge.refunded",
];

type IssueOptions = {
  name: string;
  email: string;
  source: "stripe" | "manual";
  quantity?: number;
  ref?: string; // idempotency key, e.g. checkout session + line item
  subscription?: string | null;
  paymentIntent?: string | null;
  testMode?: boolean; // bought in a Stripe test-mode checkout
};

// Returns the key and whether it was created now (false when `ref` was already issued).
export async function issueKey(p: Product, o: IssueOptions): Promise<[IssuedKey, boolean]> {
  // ponytail: quantity multiplies seats on one key; LS-style one-key-per-seat if buyers ask for it
  const limit = p.activation_limit === null ? null : p.activation_limit * (o.quantity ?? 1);
  // order_id / order_item_id / customer_id reuse the key's own id: LS clients expect integers there.
  const [created] = await q<IssuedKey>(
    `insert into license_keys (id, tenant_id, key, source, source_ref, activation_limit, expires_at,
       store_id, order_id, order_item_id, product_id, product_name, variant_id, variant_name,
       customer_id, customer_name, customer_email, stripe_subscription_id, stripe_payment_intent_id, test_mode)
     select n, $1::text, $2::text, $3::text, $4::text, $5::int, now() + make_interval(days => $6::int),
       $7::bigint, n, n, $8::bigint, $9::text, $10::bigint, $11::text, n, $12::text, $13::text, $14::text, $15::text, $16::boolean
     from (select nextval(pg_get_serial_sequence('license_keys', 'id')) as n) s
     on conflict (source_ref) do nothing
     returning *`,
    [
      p.tenant_id, randomUUID(), o.source, o.ref ?? null, limit, p.expires_after_days,
      p.store_id, p.product_id, p.product_name, p.variant_id, p.variant_name,
      o.name, o.email, o.subscription ?? null, o.paymentIntent ?? null, o.testMode ?? false,
    ],
  );
  if (created) return [created, true];
  const [existing] = await q<IssuedKey>("select * from license_keys where source_ref = $1", [o.ref]);
  return [existing, false];
}

type Sender = Pick<Tenant, "store_name" | "support_email" | "email_subject" | "email_body">;

// Sends the seller's key email. Returns false when no SMTP is configured; throws when sending fails.
export async function emailKey(k: IssuedKey, t: Sender) {
  const vars: Record<string, string> = {
    product_name: k.product_name,
    variant_name: k.variant_name,
    license_key: k.key,
    activation_limit: String(k.activation_limit ?? "unlimited"),
    expires_at: k.expires_at ? k.expires_at.toISOString().slice(0, 10) : "never",
    customer_name: k.customer_name,
    customer_email: k.customer_email,
    store_name: t.store_name ?? "",
  };
  let text = render(t.email_body || DEFAULT_BODY, vars);
  if (!text.includes(k.key)) text += `\n\nLicense key: ${k.key}`; // a custom template must never lose the key
  const sent = await sendMail({
    to: k.customer_email,
    fromName: t.store_name,
    replyTo: t.support_email,
    subject: render(t.email_subject || DEFAULT_SUBJECT, vars).replace(/[\r\n]+/g, " "),
    text,
  });
  if (sent && k.id) await q("update license_keys set emailed_at = now() where id = $1", [k.id]);
  return sent;
}

export async function connectStripe(tenantId: string, apiKey: string, webhookSecret: string, appUrl: string) {
  const stripe = new Stripe(apiKey);
  await stripe.checkout.sessions.list({ limit: 1 }); // fails fast on a wrong key or a missing permission
  let secret = webhookSecret;
  if (!secret) {
    if (!appUrl.startsWith("https://")) {
      throw new Error("Stripe can't reach this instance. Run `stripe listen --forward-to …` and paste its signing secret.");
    }
    const url = `${appUrl}/api/webhooks/stripe/${tenantId}`;
    // Stripe shows an endpoint secret only once, so replace an existing endpoint instead of reusing it.
    for (const ep of (await stripe.webhookEndpoints.list({ limit: 100 })).data) {
      if (ep.url === url) await stripe.webhookEndpoints.del(ep.id);
    }
    secret = (await stripe.webhookEndpoints.create({ url, enabled_events: STRIPE_EVENTS })).secret!;
  }
  await q("update tenants set stripe_api_key = $2, stripe_webhook_secret = $3 where id = $1", [
    tenantId,
    encrypt(apiKey),
    encrypt(secret),
  ]);
}

export function tenantStripe(t: Pick<Tenant, "stripe_api_key">) {
  return t.stripe_api_key ? new Stripe(decrypt(t.stripe_api_key)) : null;
}

// Idempotent: the webhook and the buyer's success page may both call it.
export async function fulfillCheckout(t: Tenant, stripe: Stripe, sessionId: string) {
  const s = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["line_items"] });
  if (s.payment_status === "unpaid") return { pending: true, keys: [] as IssuedKey[], emailError: null };
  const email = s.customer_details?.email ?? "";
  const keys: IssuedKey[] = [];
  let emailError: unknown = null;
  // ponytail: first 10 line items (Stripe's default page); enough for license purchases
  for (const li of s.line_items?.data ?? []) {
    if (!li.price) continue;
    const productId = typeof li.price.product === "string" ? li.price.product : li.price.product.id;
    const [p] = await q<Product>("select * from products where tenant_id = $1 and stripe_ref = any($2)", [
      t.id,
      [li.price.id, productId],
    ]);
    if (!p) continue;
    const [key] = await issueKey(p, {
      name: s.customer_details?.name ?? "",
      email,
      source: "stripe",
      quantity: li.quantity ?? 1,
      ref: `${s.id}:${li.id}`,
      subscription: typeof s.subscription === "string" ? s.subscription : (s.subscription?.id ?? null),
      paymentIntent: typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? null),
      testMode: !s.livemode,
    });
    // Not emailed yet (new key, or an earlier send failed): try again on every webhook retry.
    if (email && !key.emailed_at && (await emailKey(key, t).catch((e) => void (emailError ??= e)))) key.emailed_at = new Date();
    keys.push(key);
  }
  if (keys.length) await refreshStanding(t.id);
  return { pending: false, keys, emailError };
}

export async function handleTenantStripeWebhook(t: Tenant, raw: string, signature: string) {
  const stripe = tenantStripe(t);
  if (!stripe || !t.stripe_webhook_secret) throw new Error("Stripe is not connected");
  const event = stripe.webhooks.constructEvent(raw, signature, decrypt(t.stripe_webhook_secret));
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const { emailError } = await fulfillCheckout(t, stripe, event.data.object.id);
      if (emailError) throw emailError; // 500, so Stripe retries and the email is sent again
      break;
    }
    case "customer.subscription.deleted": // subscription keys end with the subscription, like on LS
      await q("update license_keys set status = 'expired', updated_at = now() where tenant_id = $1 and stripe_subscription_id = $2", [
        t.id,
        event.data.object.id,
      ]);
      break;
    case "charge.refunded": {
      const charge = event.data.object;
      const pi = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
      // ponytail: full refunds of one-time purchases only; subscription refunds end via cancellation
      if (charge.refunded && pi) {
        await q("update license_keys set disabled = true, updated_at = now() where tenant_id = $1 and stripe_payment_intent_id = $2", [
          t.id,
          pi,
        ]);
      }
      break;
    }
  }
}
