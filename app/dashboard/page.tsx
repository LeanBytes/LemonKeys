import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { Submit } from "@/components/submit";
import { day, Ext, Flash, one } from "@/components/ui";
import { hosted, requireTenant } from "@/lib/auth";
import { billingEnabled, capOf, fittingPlan, isPlan, keysLabel, type Plan, PLANS, trialEnds, VALID_KEY } from "@/lib/billing";
import { q } from "@/lib/db";
import { DEFAULT_BODY, DEFAULT_SUBJECT, EMAIL_PLACEHOLDERS, tenantStripe, type Product } from "@/lib/issuing";
import { appPrompt, newAppPrompt, productIds } from "@/lib/prompts";
import { CONTACT_EMAIL } from "@/lib/site";
import {
  connectStripeAccount,
  deleteAllData,
  disconnectLemonSqueezy,
  disconnectStripe,
  importLemonSqueezy,
  issueManualKey,
  openBillingPortal,
  saveEmailSettings,
  saveProduct,
  sendTestEmail,
  startCheckout,
} from "./actions";
import { CheckKey } from "./check-key";

export const metadata = { title: "Dashboard", robots: { index: false } };
export const maxDuration = 800; // a large Lemon Squeezy import takes minutes

// API keys go into plain text fields: browsers fill a saved login into every password field.
const secret = {
  type: "text",
  required: true,
  autoComplete: "off",
  spellCheck: false,
  "data-1p-ignore": true,
  "data-lpignore": "true",
  className: "input font-mono",
} as const;

// Stripe's "create restricted key" page with the name and both permissions already filled in.
const STRIPE_KEY_URL =
  "https://dashboard.stripe.com/apikeys/create?name=LemonKeys&permissions[0]=rak_checkout_session_read&permissions[1]=rak_webhook_write";

// Which "Get started" steps the seller sees: moving from Lemon Squeezy, or starting without it. Kept per browser.
const START_COOKIE = "lk_start";

async function chooseStart(fd: FormData) {
  "use server";
  (await cookies()).set(START_COOKIE, fd.get("start") === "fresh" ? "fresh" : "ls", {
    path: "/dashboard",
    maxAge: 31_536_000,
    httpOnly: true,
    sameSite: "lax",
  });
  redirect("/dashboard");
}

type Step = { title: string; done: boolean; body: ReactNode };

function CustomPrice() {
  return (
    <p className="muted mt-2">
      More than {keysLabel(PLANS.scale.keys)}: your keys keep working. Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>{" "}
      for a price.
    </p>
  );
}

function Checklist({ title, aside, steps }: { title: string; aside?: ReactNode; steps: Step[] }) {
  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {aside}
      </div>
      <ol className="mt-5 space-y-7">
        {steps.map((step, i) => (
          <li key={step.title} className="flex gap-4">
            <span
              aria-hidden
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                step.done ? "bg-lemon-300 text-zinc-900" : "border border-zinc-300 text-zinc-500"
              }`}
            >
              {step.done ? "✓" : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">
                {step.title}
                {step.done && <span className="sr-only"> (done)</span>}
              </h3>
              <div className="mt-2">{step.body}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

// A dropdown of the seller's Stripe products, or a plain ID field when Stripe can't list them.
function StripeProductField({ options, value, label }: { options: { id: string; name: string }[] | null; value: string | null; label: string }) {
  if (!options) {
    return <input name="stripe_ref" aria-label={label} defaultValue={value ?? ""} placeholder="prod_… or price_…" className="input" />;
  }
  return (
    <select name="stripe_ref" aria-label={label} defaultValue={value ?? ""} className="input">
      <option value="">Not sold on Stripe</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
      {value && !options.some((o) => o.id === value) && <option value={value}>{value}</option>}
    </select>
  );
}

export default async function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  const t = await requireTenant();
  const msg = one((await searchParams).msg);
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const [c] = await q(
    `select count(*)::int keys, count(*) filter (where source = 'lemonsqueezy')::int imported, count(*) filter (where ${VALID_KEY})::int valid,
       (select count(*)::int from instances i join license_keys k on k.id = i.license_key_id where k.tenant_id = $1) activations
     from license_keys where tenant_id = $1`,
    [t.id],
  );
  const products = await q<Product>("select * from products where tenant_id = $1 order by product_name, variant_name", [t.id]);
  // ponytail: first 100 active Stripe products; paginate if a store sells more
  const stripeProducts =
    (await tenantStripe(t)
      ?.products.list({ active: true, limit: 100 }, { timeout: 4000, maxNetworkRetries: 0 })
      .then((r) => r.data.map(({ id, name }) => ({ id, name })))
      .catch(() => null)) ?? null;
  const cap = capOf(t);
  const trial = billingEnabled && cap === 0 && trialEnds(t) > new Date();
  const paused = t.grace_ends_at && t.grace_ends_at < new Date();
  // Plans that hold the seller's valid keys; above the largest, Scale plus a custom price.
  const fitting = (Object.keys(PLANS) as Plan[]).filter((p) => PLANS[p].keys >= c.valid);
  const apiBase = hosted ? "https://api.lemonkeys.io" : appUrl;
  const prompt = appPrompt(apiBase);
  // Without a pick, sellers with Lemon Squeezy data or no data yet see the Lemon Squeezy steps.
  const picked = (await cookies()).get(START_COOKIE)?.value;
  const fromLs = c.imported > 0 || t.ls_synced_at !== null || !!t.ls_api_key || !!t.ls_test_api_key;
  const fresh = picked ? picked === "fresh" : !fromLs && (products.length > 0 || !!t.stripe_api_key);

  const planStep: Step = {
    title: "Pick a plan",
    done: cap > 0,
    body:
      cap === 0 ? (
        <>
          {trial && <p className="muted mb-3">Free until {day(trialEnds(t))}. Pick a plan before then.</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            {(fitting.length ? fitting : (["scale"] as const)).map((id) => [id, PLANS[id]] as const).map(([id, p]) => (
              <form key={id} action={startCheckout}>
                <input type="hidden" name="plan" value={id} />
                <Submit className="btn-light h-auto w-full flex-col py-4 whitespace-normal">
                  <span>
                    {p.name}: €{p.eur}/month
                  </span>
                  <span className="font-normal text-zinc-500">up to {keysLabel(p.keys)}</span>
                </Submit>
              </form>
            ))}
          </div>
          <p className="muted mt-2">Monthly, cancel any time. Prices exclude VAT.</p>
          {!fittingPlan(c.valid) && <CustomPrice />}
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm">
            {isPlan(t.plan) ? PLANS[t.plan].name : t.plan}: {c.valid.toLocaleString("en")} of {keysLabel(cap)}
          </p>
          {!fittingPlan(c.valid) && <CustomPrice />}
          <form action={openBillingPortal}>
            <Submit className="btn-light">Change plan or billing</Submit>
          </form>
        </div>
      ),
  };

  // Live and test-mode keys sync side by side, each mode with an API key of its own.
  const syncing = [t.ls_api_key && "live", t.ls_test_api_key && "test"].filter(Boolean).join(" and ");
  const missing = t.ls_api_key ? "test" : "live";
  // One form shows at a time. Its mode is a hint: the key's own mode decides where it's stored.
  const lsForm = (mode: string) => (
    <form action={importLemonSqueezy} className="space-y-3">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <label className="label" htmlFor="ls-key">
            Lemon Squeezy API key ({mode} mode)
          </label>
          <Ext href="https://app.lemonsqueezy.com/settings/api">Create one in Lemon Squeezy</Ext>
        </div>
        <input id="ls-key" name="api_key" {...secret} />
      </div>
      <label className="flex items-start gap-2 text-sm text-zinc-700">
        <input type="checkbox" name="keep_sync" defaultChecked className="mt-1" />
        <span>Keep syncing new keys until Lemon Squeezy shuts down. The key is stored encrypted and deleted after April 30, 2027.</span>
      </label>
      <Submit busy="Importing…">Import keys</Submit>
    </form>
  );

  const importStep: Step = {
    title: "Import from Lemon Squeezy",
    done: c.imported > 0 || t.ls_synced_at !== null,
    body:
      billingEnabled && cap === 0 && !trial ? (
        <p className="muted">Pick a plan first.</p>
      ) : syncing ? (
        <>
          <p className="muted mb-3">
            Syncing {syncing} mode: {c.imported.toLocaleString("en")} keys imported, last sync {day(t.ls_synced_at)}.
          </p>
          <div className="flex flex-wrap gap-3">
            <form action={importLemonSqueezy}>
              <Submit busy="Syncing…">Sync now</Submit>
            </form>
            <form action={disconnectLemonSqueezy}>
              <Submit className="btn-light">Disconnect</Submit>
            </form>
          </div>
          {!(t.ls_api_key && t.ls_test_api_key) && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-zinc-600">Add your {missing}-mode keys</summary>
              <div className="mt-3">{lsForm(missing)}</div>
            </details>
          )}
        </>
      ) : (
        <div className="space-y-3">
          {t.ls_synced_at && (
            <p className="muted">
              Imported {c.imported.toLocaleString("en")} keys on {day(t.ls_synced_at)}. Paste a key to import again.
            </p>
          )}
          {lsForm("live or test")}
        </div>
      ),
  };

  const checkStep: Step = {
    title: "Check a key",
    done: t.key_checked_at !== null,
    body:
      c.imported === 0 ? (
        <p className="muted">{t.ls_synced_at ? "No Lemon Squeezy keys to compare." : "Import first."}</p>
      ) : (
        <>
          {t.key_checked_at && <p className="muted mb-3">Matched Lemon Squeezy on {day(t.key_checked_at)}.</p>}
          <CheckKey />
        </>
      ),
  };

  const howTo = (
    <Tabs items={["I do it", "My agent does it"]} className="my-0">
      <Tab className="bg-white">
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>
            Search your code for <code className="break-all">api.lemonsqueezy.com/v1/licenses</code>.
          </li>
          <li>
            Replace the host:
            <pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-950 p-3 text-xs leading-5 text-zinc-100">
              <span className="text-red-300">- https://api.lemonsqueezy.com</span>
              {"\n"}
              <span className="text-green-300">+ {apiBase}</span>
            </pre>
          </li>
          <li>Ship the update before March 31, 2027.</li>
        </ol>
      </Tab>
      <Tab className="bg-white">
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>
            <CopyButton text={prompt} />
          </li>
          <li>Paste it into Claude Code, Cursor or Codex in your app&apos;s repository.</li>
          <li>Check the diff and ship the update before March 31, 2027.</li>
        </ol>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-zinc-600">Show the prompt</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-950 p-4 text-xs leading-5 whitespace-pre-wrap text-zinc-100">{prompt}</pre>
        </details>
      </Tab>
    </Tabs>
  );

  const appStep = (title: string, steps: ReactNode, waiting: string): Step => ({
    title,
    done: t.api_seen_at !== null,
    body: t.api_seen_at ? (
      <>
        <p className="muted">First license check arrived on {day(t.api_seen_at)}.</p>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-zinc-600">How to update an app</summary>
          <div className="mt-3">{steps}</div>
        </details>
      </>
    ) : (
      <>
        {steps}
        <p className="muted mt-3">{waiting}</p>
      </>
    ),
  });

  const newPrompt = newAppPrompt(apiBase, products);
  const code = "rounded bg-zinc-100 px-1 break-all";
  const newHowTo = (
    <Tabs items={["I do it", "My agent does it"]} className="my-0">
      <Tab className="bg-white">
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>
            When the user enters a key, send it with a device name to <code className={code}>POST {apiBase}/v1/licenses/activate</code>{" "}
            and store the <code className={code}>instance.id</code> you get back.
          </li>
          <li>
            On later launches, send both to <code className={code}>/v1/licenses/validate</code>. Accept the key only if{" "}
            <code className={code}>meta.product_id</code> is {productIds(products)}.
          </li>
          <li>
            When the user signs out, send both to <code className={code}>/v1/licenses/deactivate</code>. Details:{" "}
            <Link href="/docs/license-api">License API</Link>.
          </li>
        </ol>
      </Tab>
      <Tab className="bg-white">
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>
            <CopyButton text={newPrompt} />
          </li>
          <li>Paste it into Claude Code, Cursor or Codex in your app&apos;s repository.</li>
          <li>Check the diff and ship the update.</li>
        </ol>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-zinc-600">Show the prompt</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-950 p-4 text-xs leading-5 whitespace-pre-wrap text-zinc-100">{newPrompt}</pre>
        </details>
      </Tab>
    </Tabs>
  );

  const connectStep: Step = {
    title: "Connect Stripe",
    done: !!t.stripe_api_key,
    body: t.stripe_api_key ? (
      <>
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-sm">
            Connected. Paid checkouts of linked products get a key{process.env.SMTP_URL ? ", emailed to the buyer" : ""}.
          </p>
          <form action={disconnectStripe}>
            <Submit className="btn-light">Disconnect</Submit>
          </form>
        </div>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-zinc-600">Show the key right after checkout</summary>
          <p className="mt-2">Use this as the success URL of your Checkout or Payment Link:</p>
          <code className="break-all">{`${appUrl}/claim/${t.id}?session_id={CHECKOUT_SESSION_ID}`}</code>
        </details>
      </>
    ) : (
      <form action={connectStripeAccount} className="space-y-3">
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <label className="label" htmlFor="stripe-key">
              Stripe restricted key
            </label>
            <Ext href={STRIPE_KEY_URL}>Create one in Stripe</Ext>
          </div>
          <input id="stripe-key" name="api_key" {...secret} placeholder="rk_live_…" />
          <p className="muted mt-1">Permissions: Checkout Sessions read, Webhook Endpoints write.</p>
        </div>
        {!appUrl.startsWith("https://") && (
          <div>
            <label className="label" htmlFor="stripe-whsec">
              Webhook signing secret
            </label>
            <p className="muted mb-2">Stripe can&apos;t reach this instance. Run this and paste the secret it prints:</p>
            <pre className="mb-2 overflow-x-auto rounded-lg bg-zinc-950 p-3 text-xs leading-5 text-zinc-100">
              {`stripe listen --forward-to ${appUrl}/api/webhooks/stripe/${t.id}`}
            </pre>
            <input id="stripe-whsec" name="webhook_secret" {...secret} placeholder="whsec_…" />
          </div>
        )}
        <Submit busy="Connecting…">Connect Stripe</Submit>
      </form>
    ),
  };

  const cols = "sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_7rem_5rem]";
  const linkStep: Step = {
    title: fresh ? "Add your products" : "Link your products",
    done: products.some((p) => p.stripe_ref),
    body: (
      <div className="space-y-2">
        {products.length > 0 && !products.some((p) => p.stripe_ref) && (
          <p className="muted">Pick the Stripe product each one is sold as: only linked products get a key at checkout.</p>
        )}
        {products.length > 0 && (
          <div className={`hidden gap-3 text-xs text-zinc-500 sm:grid ${cols}`}>
            <span>Product</span>
            <span>Sold on Stripe as</span>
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
              <StripeProductField options={stripeProducts} value={p.stripe_ref} label={`Stripe product for ${name}`} />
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
            <StripeProductField options={stripeProducts} value={null} label="Stripe product" />
            <input name="activation_limit" aria-label="Activations" type="number" min="1" placeholder="Activations: unlimited" className="input" />
            <input name="expires_after_days" aria-label="Valid for days" type="number" min="1" placeholder="Valid for days: forever" className="input" />
            <Submit>Add product</Submit>
          </form>
        </details>
      </div>
    ),
  };

  return (
    <div className="space-y-8">
      <Flash msg={msg} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Overview</h1>
          <p className="muted">{t.email || "Self-hosted owner"}</p>
        </div>
        <Link href="/dashboard/keys" className="text-sm">
          <strong className="text-2xl">{c.keys.toLocaleString("en")}</strong> keys ·{" "}
          <strong className="text-2xl">{c.activations.toLocaleString("en")}</strong> activations →
        </Link>
      </div>

      {!process.env.APP_URL && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Set APP_URL to this instance&apos;s public https URL and restart. Until then, webhooks can&apos;t be registered and email
          links point to localhost.
        </p>
      )}

      {trial && (
        <p className="rounded-lg bg-zinc-100 px-4 py-3 text-sm">Free trial until {day(trialEnds(t))}. Pick a plan under Get started.</p>
      )}
      {billingEnabled && !trial && cap === 0 && t.grace_ends_at && c.valid > 0 && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          {paused
            ? "License checks for your keys are paused. Pick a plan to resume them."
            : `No paid plan: license checks for your keys stop on ${day(t.grace_ends_at)}.`}
        </p>
      )}

      <Checklist
        title="Get started"
        aside={
          <form action={chooseStart} className="flex rounded-lg bg-zinc-100 p-1 text-sm">
            {(
              [
                ["ls", "From Lemon Squeezy"],
                ["fresh", "Without Lemon Squeezy"],
              ] as const
            ).map(([value, label]) => {
              const on = (value === "fresh") === fresh;
              return (
                <button
                  key={value}
                  name="start"
                  value={value}
                  aria-pressed={on}
                  className={`rounded-md px-3 py-1 ${on ? "bg-white font-medium shadow-sm" : "text-zinc-600 hover:text-zinc-900"}`}
                >
                  {label}
                </button>
              );
            })}
          </form>
        }
        steps={[
          ...(fresh
            ? [
                connectStep,
                linkStep,
                products.length
                  ? appStep("Add license checks to your app", newHowTo, "Waiting for the first license check. Test with a key from Issue a key by hand below.")
                  : { title: "Add license checks to your app", done: false, body: <p className="muted">Add a product first.</p> },
              ]
            : [importStep, checkStep, appStep("Update your app", howTo, "Waiting for the first license check from your app.")]),
          ...(billingEnabled ? [planStep] : []),
        ]}
      />
      {!fresh && <Checklist title="Sell new keys with Stripe" steps={[connectStep, linkStep]} />}

      {products.length > 0 && (
        <section className="card">
          <h2 className="mb-1 font-semibold">Issue a key by hand</h2>
          <p className="muted mb-4">For support cases, giveaways or press.</p>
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
        </section>
      )}

      <section className="card">
        <h2 className="mb-1 font-semibold">Key email</h2>
        <p className="muted mb-4">Sent with every new key.</p>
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
      </section>

      <section className="card border-red-200">
        <h2 className="font-semibold text-red-700">Danger zone</h2>
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium">Delete all keys and settings</summary>
          <form action={deleteAllData} className="mt-3 space-y-3">
            <p className="muted">
              Deletes every key, activation and product, and disconnects Lemon Squeezy and Stripe. Apps that check these keys with
              LemonKeys will reject them.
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
    </div>
  );
}
