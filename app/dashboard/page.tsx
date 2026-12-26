import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { day, Flash, one } from "@/components/ui";
import { hosted, requireTenant, type Tenant } from "@/lib/auth";
import { billingEnabled, capOf, isPlan, keysLabel, PLANS, trialEnds } from "@/lib/billing";
import { appPrompt, newAppPrompt, productIds } from "@/lib/prompts";
import { connectionsOf } from "@/lib/sales";
import { START_COOKIE } from "@/lib/site";
import { chooseStart } from "./actions";
import { CheckKey } from "./check-key";
import { LsImportForm } from "./ls-import-form";
import {
  appUrl,
  counts,
  type Counts,
  lsSummary,
  Payments,
  PlanPicker,
  ProductList,
  products as productsOf,
} from "./parts";

export const metadata = { title: "Dashboard", robots: { index: false } };
export const maxDuration = 800; // a large Lemon Squeezy import takes minutes

type Step = { title: string; done: boolean; body: ReactNode };

function Checklist({ title, steps }: { title: string; steps: Step[] }) {
  return (
    <section className="card">
      <h2 className="font-semibold">{title}</h2>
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

// The dashboard asks a new account one question, then walks it through the onboarding it picked. Once every step is
// done, it shows the overview; changes happen in Settings.
export default async function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  const t = await requireTenant();
  const msg = one((await searchParams).msg);
  const c = await counts(t.id);
  const products = await productsOf(t.id);
  const conns = await connectionsOf(t.id);
  const picked = (await cookies()).get(START_COOKIE)?.value;
  const fromLs = c.imported > 0 || t.ls_synced_at !== null || !!t.ls_api_key || !!t.ls_test_api_key;
  const hasData = fromLs || products.length > 0 || conns.length > 0;
  if (!picked && !hasData) return <Choice msg={msg} />;
  const fresh = picked ? picked === "fresh" : !fromLs;

  const cap = capOf(t);
  const trial = billingEnabled && cap === 0 && trialEnds(t) > new Date();
  const apiBase = hosted ? "https://api.lemonkeys.io" : appUrl();

  const planStep: Step = { title: "Pick a plan", done: cap > 0, body: <PlanPicker t={t} valid={c.valid} /> };
  const importStep: Step = {
    title: "Import from Lemon Squeezy",
    done: c.imported > 0 || t.ls_synced_at !== null,
    body:
      billingEnabled && cap === 0 && !trial ? (
        <p className="muted">Pick a plan first.</p>
      ) : c.imported > 0 || t.ls_synced_at !== null ? (
        <p className="muted">
          {lsSummary(t, c)} <Link href="/dashboard/settings#lemon-squeezy">Change in Settings</Link>
        </p>
      ) : (
        <LsImportForm />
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
  const appStep = (title: string, how: ReactNode, waiting: string): Step => ({
    title,
    done: t.api_seen_at !== null,
    body: t.api_seen_at ? (
      <p className="muted">First license check arrived on {day(t.api_seen_at)}.</p>
    ) : (
      <>
        {how}
        <p className="muted mt-3">{waiting}</p>
      </>
    ),
  });
  const connectStep: Step = { title: "Connect your payment provider", done: conns.length > 0, body: <Payments t={t} conns={conns} /> };
  const linkStep: Step = {
    title: fresh ? "Add your products" : "Link your products",
    done: products.some((p) => p.sale_ref),
    body: <ProductList products={products} conns={conns} />,
  };

  const lists: [string, Step[]][] = fresh
    ? [
        [
          "Get started",
          [
            connectStep,
            linkStep,
            products.length
              ? appStep(
                  "Add license checks to your app",
                  <NewAppHowTo apiBase={apiBase} prompt={newAppPrompt(apiBase, products)} ids={productIds(products)} />,
                  "Waiting for the first license check. Test with a key you issue on the Keys page.",
                )
              : { title: "Add license checks to your app", done: false, body: <p className="muted">Add a product first.</p> },
            ...(billingEnabled ? [planStep] : []),
          ],
        ],
      ]
    : [
        [
          "Get started",
          [
            importStep,
            checkStep,
            appStep("Update your app", <HowTo apiBase={apiBase} />, "Waiting for the first license check from your app."),
            ...(billingEnabled ? [planStep] : []),
          ],
        ],
        ["Sell new keys", [connectStep, linkStep]],
      ];
  if (lists.every(([, steps]) => steps.every((s) => s.done))) return <Overview t={t} c={c} msg={msg} trial={trial} />;

  return (
    <div className="space-y-8">
      <Flash msg={msg} />
      <Notices t={t} c={c} trial={false} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">{fresh ? "Start from scratch" : "Migrate from Lemon Squeezy"}</h1>
        {!hasData && (
          <form action={chooseStart}>
            <button className="text-sm text-zinc-500 hover:text-zinc-900">Change</button>
          </form>
        )}
      </div>
      {lists.map(([title, steps]) => (
        <Checklist key={title} title={title} steps={steps} />
      ))}
    </div>
  );
}

function Choice({ msg }: { msg: string }) {
  const options = [
    ["ls", "Migrate from Lemon Squeezy", "Import your license keys. Your apps keep working."],
    ["fresh", "Start from scratch", "Sell license keys with Stripe, Paddle, Polar or Dodo Payments and check them in your app."],
  ] as const;
  return (
    <div className="mx-auto max-w-3xl space-y-8 py-6">
      <Flash msg={msg} />
      <h1 className="text-center text-2xl font-bold">Do you want to migrate?</h1>
      <form action={chooseStart} className="grid gap-4 sm:grid-cols-2">
        {options.map(([value, title, text]) => (
          <button key={value} name="start" value={value} className="card flex flex-col items-start text-left transition hover:border-zinc-900">
            <span className="block text-lg font-semibold">{title}</span>
            <span className="muted mt-2 block">{text}</span>
          </button>
        ))}
      </form>
    </div>
  );
}

function Overview({ t, c, msg, trial }: { t: Tenant; c: Counts; msg: string; trial: boolean }) {
  const cap = capOf(t);
  const plan = billingEnabled && cap > 0 && isPlan(t.plan) ? `${PLANS[t.plan].name}: up to ${keysLabel(cap)}` : null;
  const stats = [
    ["Valid keys", c.valid, plan],
    ["Activations", c.activations, null],
    ["New keys", c.new_keys, "Last 30 days"],
  ] as const;
  return (
    <div className="space-y-8">
      <Flash msg={msg} />
      <Notices t={t} c={c} trial={trial} />
      <h1 className="text-2xl font-bold">Overview</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map(([label, value, note]) => (
          <Link key={label} href="/dashboard/keys" className="card block transition hover:border-zinc-900">
            <span className="text-sm text-zinc-500">{label}</span>
            <span className="mt-1 block text-3xl font-bold tabular-nums">{value.toLocaleString("en")}</span>
            {note && <span className="muted mt-1 block">{note}</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}

// What needs attention before anything else: a self-hosted instance without APP_URL, the trial, license checks stopping.
function Notices({ t, c, trial }: { t: Tenant; c: Counts; trial: boolean }) {
  const paused = t.grace_ends_at && t.grace_ends_at < new Date();
  return (
    <>
      {!process.env.APP_URL && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Set APP_URL to this instance&apos;s public https URL and restart. Until then, webhooks can&apos;t be registered and email
          links point to localhost.
        </p>
      )}
      {trial && (
        <p className="rounded-lg bg-zinc-100 px-4 py-3 text-sm">
          Free trial until {day(trialEnds(t))}. <Link href="/dashboard/settings#plan">Pick a plan</Link>
        </p>
      )}
      {billingEnabled && capOf(t) === 0 && !(trialEnds(t) > new Date()) && t.grace_ends_at && c.valid > 0 && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          {paused
            ? "License checks for your keys are paused. Pick a plan to resume them."
            : `No paid plan: license checks for your keys stop on ${day(t.grace_ends_at)}.`}
        </p>
      )}
    </>
  );
}

function HowTo({ apiBase }: { apiBase: string }) {
  const prompt = appPrompt(apiBase);
  return (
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
        <AgentSteps prompt={prompt} ship="Check the diff and ship the update before March 31, 2027." />
      </Tab>
    </Tabs>
  );
}

function NewAppHowTo({ apiBase, prompt, ids }: { apiBase: string; prompt: string; ids: string }) {
  const code = "rounded bg-zinc-100 px-1 break-all";
  return (
    <Tabs items={["I do it", "My agent does it"]} className="my-0">
      <Tab className="bg-white">
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>
            When the user enters a key, send it with a device name to <code className={code}>POST {apiBase}/v1/licenses/activate</code>{" "}
            and store the <code className={code}>instance.id</code> you get back.
          </li>
          <li>
            On later launches, send both to <code className={code}>/v1/licenses/validate</code>. Accept the key only if{" "}
            <code className={code}>meta.product_id</code> is {ids}.
          </li>
          <li>
            When the user signs out, send both to <code className={code}>/v1/licenses/deactivate</code>. Details:{" "}
            <Link href="/docs/license-api">License API</Link>.
          </li>
        </ol>
      </Tab>
      <Tab className="bg-white">
        <AgentSteps prompt={prompt} ship="Check the diff and ship the update." />
      </Tab>
    </Tabs>
  );
}

function AgentSteps({ prompt, ship }: { prompt: string; ship: string }) {
  return (
    <>
      <ol className="list-decimal space-y-3 pl-5 text-sm">
        <li>
          <CopyButton text={prompt} />
        </li>
        <li>Paste it into Claude Code, Cursor or Codex in your app&apos;s repository.</li>
        <li>{ship}</li>
      </ol>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-zinc-600">Show the prompt</summary>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-950 p-4 text-xs leading-5 whitespace-pre-wrap text-zinc-100">{prompt}</pre>
      </details>
    </>
  );
}
