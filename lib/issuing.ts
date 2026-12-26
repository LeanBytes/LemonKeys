// Issues new license keys after Lemon Squeezy: from the seller's own payment provider (see sales.ts), or by hand.
// New keys reuse the product's Lemon Squeezy IDs, so existing `meta.product_id` checks pass.
import { randomUUID } from "node:crypto";
import type { Tenant } from "./auth";
import { q } from "./db";
import { sendMail } from "./mail";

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
  sale_ref: string | null; // the product's or price's ID at the payment provider
  store_name?: string | null; // the Lemon Squeezy store's name, where a list joins it in
};

// A purchase gets one key, so a product at a payment provider sells one product at most.
export const LINKED_TWICE = "Link each product at your payment provider to one product only: a purchase gets one key.";

// Saves the dashboard's product list in one go, refused as a whole if it would link a provider's product twice.
export async function updateProducts(tenantId: string, rows: Pick<Product, "id" | "activation_limit" | "expires_after_days" | "sale_ref">[]) {
  const links = await q<Pick<Product, "id" | "sale_ref">>("select id, sale_ref from products where tenant_id = $1", [tenantId]);
  const refs = new Map(links.map((p) => [p.id, p.sale_ref]));
  for (const r of rows) if (refs.has(r.id)) refs.set(r.id, r.sale_ref);
  const linked = [...refs.values()].filter((ref) => ref !== null);
  if (new Set(linked).size < linked.length) throw new Error(LINKED_TWICE);
  await q(
    `update products p set activation_limit = r.activation_limit, expires_after_days = r.expires_after_days, sale_ref = r.sale_ref
     from jsonb_to_recordset($2::jsonb) as r(id int, activation_limit int, expires_after_days int, sale_ref text)
     where p.tenant_id = $1 and p.id = r.id`,
    [tenantId, JSON.stringify(rows)],
  );
}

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

type IssueOptions = {
  name: string;
  email: string;
  source: string; // a payment provider, or "manual"
  quantity?: number;
  ref?: string; // idempotency key: the order and its line
  subscription?: string | null;
  payment?: string | null;
  testMode?: boolean; // bought in a test-mode or sandbox checkout
};

// Returns the key and whether it was created now (false when `ref` was already issued).
export async function issueKey(p: Product, o: IssueOptions): Promise<[IssuedKey, boolean]> {
  // ponytail: quantity multiplies seats on one key; LS-style one-key-per-seat if buyers ask for it
  const limit = p.activation_limit === null ? null : p.activation_limit * (o.quantity ?? 1);
  // order_id / order_item_id / customer_id reuse the key's own id: LS clients expect integers there.
  const [created] = await q<IssuedKey>(
    `insert into license_keys (id, tenant_id, key, source, source_ref, activation_limit, expires_at,
       store_id, order_id, order_item_id, product_id, product_name, variant_id, variant_name,
       customer_id, customer_name, customer_email, subscription_ref, payment_ref, test_mode)
     select n, $1::text, $2::text, $3::text, $4::text, $5::int, now() + make_interval(days => $6::int),
       $7::bigint, n, n, $8::bigint, $9::text, $10::bigint, $11::text, n, $12::text, $13::text, $14::text, $15::text, $16::boolean
     from (select nextval(pg_get_serial_sequence('license_keys', 'id')) as n) s
     on conflict (source_ref) do nothing
     returning *`,
    [
      p.tenant_id, randomUUID(), o.source, o.ref ?? null, limit, p.expires_after_days,
      p.store_id, p.product_id, p.product_name, p.variant_id, p.variant_name,
      o.name, o.email, o.subscription ?? null, o.payment ?? null, o.testMode ?? false,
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
