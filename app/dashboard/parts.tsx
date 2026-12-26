// Pieces shared by the dashboard's onboarding, overview, settings and keys pages.
import Link from "next/link";
import { Submit } from "@/components/submit";
import { day, Ext } from "@/components/ui";
import type { Tenant } from "@/lib/auth";
import { capOf, fittingPlan, isPlan, keysLabel, type Plan, PLANS, trialEnds, VALID_KEY } from "@/lib/billing";
import { q } from "@/lib/db";
import { DEFAULT_BODY, DEFAULT_SUBJECT, EMAIL_PLACEHOLDERS, type Product } from "@/lib/issuing";
import { type Connection, PROVIDERS, type Provider, saleProducts, successUrl, webhookUrl } from "@/lib/sales";
import { CONTACT_EMAIL } from "@/lib/site";
import {
  connectPayments,
  deleteAllData,
  disconnectLemonSqueezy,
  disconnectPayments,
  importLemonSqueezy,
  issueManualKey,
  openBillingPortal,
  saveEmailSettings,
  saveProduct,
  sendTestEmail,
  startCheckout,
} from "./actions";
import { CheckKey } from "./check-key";

export const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";

// API keys go into plain text fields: browsers fill a saved login into every password field.
export const secret = {
  type: "text",
  required: true,
  autoComplete: "off",
  spellCheck: false,
  "data-1p-ignore": true,
  "data-lpignore": "true",
  className: "input font-mono",
} as const;

// Where each provider makes API keys, and what ours needs. Stripe's link fills in the name and both permissions.
const KEYS: Record<Provider, { url: string; needs: string; example: string }> = {
  stripe: {
    url: "https://dashboard.stripe.com/apikeys/create?name=LemonKeys&permissions[0]=rak_checkout_session_read&permissions[1]=rak_webhook_write",
    needs: "Restricted key with Checkout Sessions read, Webhook Endpoints write.",
    example: "rk_live_…",
  },
  paddle: {
    url: "https://vendors.paddle.com/authentication-v2",
    needs: "Permissions: Notification settings write (not Notifications); Transactions, Customers, Products read.",
    example: "pdl_live_apikey_…",
  },
  polar: {
    url: "https://polar.sh/to/dashboard/settings",
    needs: "Organization access token with webhooks:read, webhooks:write, orders:read, checkouts:read, products:read.",
    example: "polar_oat_…",
  },
  dodo: {
    url: "https://app.dodopayments.com/developer/api-keys",
    needs: "Permissions: Webhooks write; Payments, Subscriptions, Products read.",
    example: "dodo_live_…",
  },
};

export type Counts = {
  keys: number;
  imported: number;
  imported_test: number;
  valid: number;
  new_keys: number;
  activations: number;
};

// Activations and new keys count live keys only, like plans do.
export async function counts(tenantId: string) {
  const [c] = await q<Counts>(
    `select count(*)::int keys, count(*) filter (where source = 'lemonsqueezy')::int imported,
       count(*) filter (where source = 'lemonsqueezy' and test_mode)::int imported_test,
       count(*) filter (where ${VALID_KEY})::int valid,
       count(*) filter (where not test_mode and created_at > now() - interval '30 days')::int new_keys,
       (select count(*)::int from instances i join license_keys k on k.id = i.license_key_id
        where k.tenant_id = $1 and not k.test_mode) activations
     from license_keys where tenant_id = $1`,
    [tenantId],
  );
  return c;
}

export const products = (tenantId: string) =>
  q<Product>("select * from products where tenant_id = $1 order by product_name, variant_name", [tenantId]);

const n = (v: number) => v.toLocaleString("en");

export function lsSummary(t: Tenant, c: Counts) {
  const keys = c.imported_test ? `${n(c.imported - c.imported_test)} live and ${n(c.imported_test)} test keys` : `${n(c.imported)} keys`;
  return `${keys} imported, ${t.ls_api_key || t.ls_test_api_key ? "syncing" : `last on ${day(t.ls_synced_at)}`}.`;
}

// A Lemon Squeezy API key sees one mode only: one field per mode, each optional. The key's own mode decides where it's
// stored, so a key pasted into the wrong field still lands right.
export function LsImportForm({ test = true, live = true }: { test?: boolean; live?: boolean }) {
  const field = (mode: "test" | "live", label: string) => (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <label className="label" htmlFor={`ls-${mode}`}>
          {label}
        </label>
        {(mode === "test" || !test) && <Ext href="https://app.lemonsqueezy.com/settings/api">Create API keys in Lemon Squeezy</Ext>}
      </div>
      <input id={`ls-${mode}`} name={`api_key_${mode}`} {...secret} required={false} placeholder={`${mode === "test" ? "Test" : "Live"}-mode API key`} />
    </div>
  );
  return (
    <form action={importLemonSqueezy} className="space-y-4">
      {test && field("test", "Keys in test mode?")}
      {live && field("live", "Keys in live mode?")}
      <label className="flex items-start gap-2 text-sm text-zinc-700">
        <input type="checkbox" name="keep_sync" defaultChecked className="mt-1" />
        <span>
          Keep syncing new keys until Lemon Squeezy shuts down. Only the last login you import from keeps syncing, one for live and
          one for test mode. API keys are stored encrypted and deleted after April 30, 2027.
        </span>
      </label>
      <Submit busy="Importing…">Import keys</Submit>
    </form>
  );
}

export function LsSettings({ t, c }: { t: Tenant; c: Counts }) {
  const rows = [
    ["Live mode", t.ls_api_key, c.imported - c.imported_test],
    ["Test mode", t.ls_test_api_key, c.imported_test],
  ] as const;
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
        {rows.map(([mode, key, keys]) => (
          <div key={mode} className="contents">
            <dt className="text-zinc-500">{mode}</dt>
            <dd>
              {key ? "Syncing" : "Not connected"}
              {keys > 0 && ` · ${n(keys)} keys`}
            </dd>
          </div>
        ))}
      </dl>
      {(t.ls_api_key || t.ls_test_api_key) && (
        <>
          <p className="muted">Last sync {day(t.ls_synced_at)}.</p>
          <div className="flex flex-wrap gap-3">
            <form action={importLemonSqueezy}>
              <Submit busy="Syncing…">Sync now</Submit>
            </form>
            <form action={disconnectLemonSqueezy}>
              <Submit className="btn-light">Disconnect</Submit>
            </form>
          </div>
        </>
      )}
      {c.imported > 0 && (
        <p className="muted">Keys imported with “Keep syncing” off get their order data when you import them again with the API key.</p>
      )}
      {!(t.ls_api_key && t.ls_test_api_key) && (
        <details open={!t.ls_api_key && !t.ls_test_api_key} className="text-sm">
          <summary className="cursor-pointer text-zinc-600">Import keys</summary>
          <div className="mt-3">
            <LsImportForm test={!t.ls_test_api_key} live={!t.ls_api_key} />
          </div>
        </details>
      )}
      {c.imported > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-600">Check a key</summary>
          <div className="mt-3">
            <CheckKey />
          </div>
        </details>
      )}
    </div>
  );
}

function CustomPrice() {
  return (
    <p className="muted mt-2">
      More than {keysLabel(PLANS.scale.keys)}: your keys keep working. Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>{" "}
      for a price.
    </p>
  );
}

// The plans that hold the seller's valid keys (above the largest: Scale plus a custom price), or the current plan.
export function PlanPicker({ t, valid }: { t: Tenant; valid: number }) {
  const cap = capOf(t);
  if (cap > 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm">
          {isPlan(t.plan) ? PLANS[t.plan].name : t.plan}: {n(valid)} of {keysLabel(cap)}
        </p>
        {!fittingPlan(valid) && <CustomPrice />}
        <form action={openBillingPortal}>
          <Submit className="btn-light">Change plan or billing</Submit>
        </form>
      </div>
    );
  }
  const fitting = (Object.keys(PLANS) as Plan[]).filter((p) => PLANS[p].keys >= valid);
  return (
    <>
      {trialEnds(t) > new Date() && <p className="muted mb-3">Free until {day(trialEnds(t))}. Pick a plan before then.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {(fitting.length ? fitting : (["scale"] as const)).map((id) => (
          <form key={id} action={startCheckout}>
            <input type="hidden" name="plan" value={id} />
            <Submit className="btn-light h-auto w-full flex-col py-4 whitespace-normal">
              <span>
                {PLANS[id].name}: €{PLANS[id].eur}/month
              </span>
              <span className="font-normal text-zinc-500">up to {keysLabel(PLANS[id].keys)}</span>
            </Submit>
          </form>
        ))}
      </div>
      <p className="muted mt-2">Monthly, cancel any time. Prices exclude VAT.</p>
      {!fittingPlan(valid) && <CustomPrice />}
    </>
  );
}

const label = (c: Pick<Connection, "provider" | "test_mode">) => `${PROVIDERS[c.provider]}${c.test_mode ? " (test mode)" : ""}`;

// Where buyers land after paying, to see their key at once. Paddle adds nothing to a success URL: its checkout callback does.
function SuccessUrl({ c }: { c: Connection }) {
  const url = successUrl(appUrl(), c);
  const [where, value] =
    c.provider === "paddle"
      ? ["Add this to Paddle.Initialize() on your checkout page:", `eventCallback: (e) => { if (e.name === "checkout.completed") location.href = "${url}" + e.data.transaction_id; },`]
      : [c.provider === "dodo" ? "Use this as the return URL of your checkout or payment link:" : "Use this as the success URL of your checkout or payment link:", url];
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-zinc-600">Show the key right after checkout</summary>
      <p className="mt-2">{where}</p>
      <code className="break-all">{value}</code>
    </details>
  );
}

// The seller's connected payment providers, and a form to connect one per provider. Each closed until picked.
export function Payments({ t, conns }: { t: Tenant; conns: Connection[] }) {
  const url = appUrl();
  return (
    <div className="space-y-4">
      {conns.map((c) => (
        <div key={c.id}>
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-sm">
              <span className="font-medium">{label(c)}</span>: paid checkouts of linked products get a key
              {process.env.SMTP_URL ? ", emailed to the buyer" : ""}.
            </p>
            <form action={disconnectPayments}>
              <input type="hidden" name="id" value={c.id} />
              <Submit className="btn-light">Disconnect</Submit>
            </form>
          </div>
          <SuccessUrl c={c} />
        </div>
      ))}
      <div className="space-y-2">
        {(Object.keys(PROVIDERS) as Provider[]).map((p) => (
          <details key={p} className="rounded-lg border border-zinc-200 px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium">
              {conns.some((c) => c.provider === p) ? `Connect another ${PROVIDERS[p]} account` : `Connect ${PROVIDERS[p]}`}
            </summary>
            <form action={connectPayments} className="mt-3 space-y-3">
              <input type="hidden" name="provider" value={p} />
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <label className="label" htmlFor={`${p}-key`}>
                    {PROVIDERS[p]} API key
                  </label>
                  <Ext href={KEYS[p].url}>Create one in {PROVIDERS[p]}</Ext>
                </div>
                <input id={`${p}-key`} name="api_key" {...secret} placeholder={KEYS[p].example} />
                <p className="muted mt-1">{KEYS[p].needs} Test-mode and sandbox keys work too.</p>
              </div>
              {p === "stripe" && !url.startsWith("https://") && (
                <div>
                  <label className="label" htmlFor="stripe-whsec">
                    Webhook signing secret
                  </label>
                  <p className="muted mb-2">Stripe can&apos;t reach this instance. Run this and paste the secret it prints:</p>
                  <pre className="mb-2 overflow-x-auto rounded-lg bg-zinc-950 p-3 text-xs leading-5 text-zinc-100">
                    {`stripe listen --forward-to ${webhookUrl(url, "stripe", t.id)}`}
                  </pre>
                  <input id="stripe-whsec" name="webhook_secret" {...secret} placeholder="whsec_…" />
                </div>
              )}
              <Submit busy="Connecting…">Connect {PROVIDERS[p]}</Submit>
            </form>
          </details>
        ))}
      </div>
    </div>
  );
}

type Options = { label: string; items: { id: string; name: string }[] }[] | null;

// A dropdown of the products in every connected account, or a plain ID field when none could list them.
function SaleProductField({ options, value, label: name }: { options: Options; value: string | null; label: string }) {
  if (!options) {
    return <input name="sale_ref" aria-label={name} defaultValue={value ?? ""} placeholder="Product ID at your provider" className="input" />;
  }
  return (
    <select name="sale_ref" aria-label={name} defaultValue={value ?? ""} className="input">
      <option value="">Not sold yet</option>
      {options.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.items.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </optgroup>
      ))}
      {value && !options.some((g) => g.items.some((o) => o.id === value)) && <option value={value}>{value}</option>}
    </select>
  );
}

const cols = "sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_7rem_5rem]";

// Asks the payment providers for the seller's products only when it renders: the overview never does.
export async function ProductList({ products, conns }: { products: Product[]; conns: Connection[] }) {
  const lists = await saleProducts(conns);
  const groups = conns.flatMap((c, i) => (lists[i] ? [{ label: label(c), items: lists[i] }] : []));
  const options: Options = groups.length ? groups : null;
  return (
    <div className="space-y-2">
      {products.length > 0 && !products.some((p) => p.sale_ref) && (
        <p className="muted">Pick what each one is sold as: only linked products get a key at checkout.</p>
      )}
      {products.length > 0 && (
        <div className={`hidden gap-3 text-xs text-zinc-500 sm:grid ${cols}`}>
          <span>Product</span>
          <span>Sold as</span>
          <span>Activations</span>
          <span>Valid for (days)</span>
        </div>
      )}
      {products.map((p) => {
        const name = `${p.product_name} · ${p.variant_name}`;
        return (
          <form key={p.id} action={saveProduct} className={`grid items-center gap-3 ${cols}`}>
            <input type="hidden" name="id" value={p.id} />
            <span className="text-sm font-medium">
              {name}
              <span className="block text-xs font-normal text-zinc-500">
                product_id {p.product_id}
                {p.variant_id !== p.product_id && ` · variant_id ${p.variant_id}`}
              </span>
            </span>
            <SaleProductField options={options} value={p.sale_ref} label={`Sold as, for ${name}`} />
            <input
              name="activation_limit"
              type="number"
              min="1"
              aria-label={`Activations for ${name}`}
              defaultValue={p.activation_limit ?? ""}
              placeholder="Unlimited"
              className="input"
            />
            <input
              name="expires_after_days"
              type="number"
              min="1"
              aria-label={`Days ${name} is valid for`}
              defaultValue={p.expires_after_days ?? ""}
              placeholder="Forever"
              className="input"
            />
            <Submit className="btn-light">Save</Submit>
          </form>
        );
      })}
      <details open={products.length === 0} className="rounded-lg border border-dashed border-zinc-300 p-3">
        <summary className="cursor-pointer text-sm font-medium">Add a product</summary>
        <form action={saveProduct} className="mt-3 grid items-end gap-3 sm:grid-cols-3">
          <input name="product_name" aria-label="Product name" required placeholder="Product name" className="input" />
          <input name="variant_name" aria-label="Variant name" placeholder="Variant (Default)" className="input" />
          <SaleProductField options={options} value={null} label="Sold as" />
          <input name="activation_limit" aria-label="Activations" type="number" min="1" placeholder="Activations: unlimited" className="input" />
          <input name="expires_after_days" aria-label="Valid for days" type="number" min="1" placeholder="Valid for days: forever" className="input" />
          <Submit>Add product</Submit>
        </form>
      </details>
    </div>
  );
}

export function EmailSettings({ t }: { t: Tenant }) {
  return (
    <form action={saveEmailSettings} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-zinc-500">
          Sender name
          <input name="store_name" defaultValue={t.store_name ?? ""} placeholder="Your company or app" className="input" />
        </label>
        <label className="text-xs text-zinc-500">
          Reply-to email
          <input name="support_email" type="email" defaultValue={t.support_email ?? ""} placeholder="support@example.com" className="input" />
        </label>
      </div>
      <label className="block text-xs text-zinc-500">
        Subject
        <input name="email_subject" defaultValue={t.email_subject ?? DEFAULT_SUBJECT} className="input" />
      </label>
      <label className="block text-xs text-zinc-500">
        Message (plain text)
        <textarea name="email_body" rows={12} defaultValue={t.email_body ?? DEFAULT_BODY} className="input font-mono" />
      </label>
      <p className="text-xs text-zinc-500">Placeholders: {EMAIL_PLACEHOLDERS.map((p) => `{{${p}}}`).join(" ")}</p>
      <div className="flex flex-wrap gap-3">
        <Submit className="btn-light">Save</Submit>
        <Submit formAction={sendTestEmail} className="btn-light" busy="Sending…">
          Save and send me a test
        </Submit>
      </div>
    </form>
  );
}

export function IssueKey({ products }: { products: Product[] }) {
  if (!products.length) {
    return (
      <p className="muted">
        Add a product in <Link href="/dashboard/settings#products">Settings</Link> first.
      </p>
    );
  }
  return (
    <form action={issueManualKey} className="grid items-end gap-3 sm:grid-cols-[2fr_2fr_2fr_auto]">
      <select name="product" aria-label="Product" className="input" required>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.product_name} · {p.variant_name}
          </option>
        ))}
      </select>
      <input name="email" aria-label="Buyer email" type="email" required placeholder="Buyer email" className="input" />
      <input name="name" aria-label="Buyer name" placeholder="Buyer name" className="input" />
      <Submit>Issue</Submit>
      <label className="flex items-center gap-2 text-sm sm:col-span-4">
        <input type="checkbox" name="send" /> Email the key to the buyer
      </label>
    </form>
  );
}

export function DangerZone() {
  return (
    <section className="card border-red-200">
      <h2 className="font-semibold text-red-700">Danger zone</h2>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium">Delete all keys and settings</summary>
        <form action={deleteAllData} className="mt-3 space-y-3">
          <p className="muted">
            Deletes every key, activation and product, and disconnects Lemon Squeezy and your payment providers. Apps that check
            these keys with LemonKeys will reject them.
          </p>
          <div>
            <label className="label" htmlFor="confirm-delete">
              Type delete to confirm
            </label>
            <div className="flex flex-wrap gap-3">
              <input
                id="confirm-delete"
                name="confirm"
                required
                pattern="delete"
                title="Type delete"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                className="input max-w-xs"
              />
              <Submit className="btn bg-red-600 hover:bg-red-700" busy="Deleting…">
                Delete everything
              </Submit>
            </div>
          </div>
        </form>
      </details>
    </section>
  );
}
