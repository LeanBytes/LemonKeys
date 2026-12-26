import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { day, Flash } from "@/components/ui";
import { hosted, type Tenant } from "@/lib/auth";
import { billingEnabled, capOf, trialEnds } from "@/lib/billing";
import { appPrompt, newAppPrompt, productIds } from "@/lib/prompts";
import { connectionsOf } from "@/lib/sales";
import { START_COOKIE } from "@/lib/site";
import { chooseStart } from "./actions";
import { CheckKey } from "./check-key";
import { LsImportForm } from "./ls-import-form";
import { appUrl, counts, type Counts, LsSettings, Payments, PlanPicker, ProductList, products as productsOf, providerName } from "./parts";

type Step = { title: string; done: boolean; body: ReactNode };

const fromLs = (t: Tenant) => t.ls_synced_at !== null || !!t.ls_api_key || !!t.ls_test_api_key;

// Sellers who chose to migrate from Lemon Squeezy, or, without that choice in this browser, who imported from it.
export const migrates = (t: Tenant, picked: string | undefined) => (picked ? picked !== "fresh" : fromLs(t));

// The steps of the onboarding the seller picked: migrating from Lemon Squeezy, or starting from scratch.
export async function onboarding(t: Tenant) {
  const picked = (await cookies()).get(START_COOKIE)?.value;
  const c = await counts(t.id);
  const products = await productsOf(t.id);
  const conns = await connectionsOf(t.id);
  const hasData = fromLs(t) || products.length > 0 || conns.length > 0;
  const fresh = !migrates(t, picked);

  const cap = capOf(t);
  const trial = billingEnabled && cap === 0 && trialEnds(t) > new Date();
  const apiBase = hosted ? "https://api.lemonkeys.io" : appUrl();
  const imported = c.imported > 0 || t.ls_synced_at !== null;
  const at = providerName(conns);

  const planStep: Step = { title: "Pick a plan", done: cap > 0, body: <PlanPicker t={t} valid={c.valid} /> };
  const importStep: Step = {
    title: "Import from Lemon Squeezy",
    done: imported,
    body: billingEnabled && cap === 0 && !trial ? <p className="muted">Pick a plan first.</p> : imported ? <LsSettings t={t} c={c} /> : <LsImportForm />,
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
    body: (
      <>
        <p className="muted mb-3">
          {fresh
            ? `Only products linked to a product at ${at} get a key at checkout.`
            : `For each Lemon Squeezy product you keep selling, pick its product at ${at}. Its buyers get keys for the Lemon Squeezy product, so your app accepts them.`}
        </p>
        <ProductList products={products} conns={conns} />
      </>
    ),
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
          "Move your keys",
          [
            importStep,
            checkStep,
            appStep("Update your app", <HowTo apiBase={apiBase} />, "Waiting for the first license check from your app."),
            ...(billingEnabled ? [planStep] : []),
          ],
        ],
        ["Sell new keys", [connectStep, linkStep]],
      ];
  return { t, c, picked, hasData, fresh, trial, lists, done: lists.every(([, steps]) => steps.every((s) => s.done)) };
}

export function OnboardingPage({ o, msg }: { o: Awaited<ReturnType<typeof onboarding>>; msg: string }) {
  return (
    <div className="space-y-8">
      <Flash msg={msg} />
      <Notices t={o.t} c={o.c} trial={false} />
      <div className="space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-2xl font-bold">{o.fresh ? "Start from scratch" : "Migrate from Lemon Squeezy"}</h1>
          {!o.hasData && (
            <form action={chooseStart}>
              <button className="text-sm text-zinc-500 hover:text-zinc-900">Change</button>
            </form>
          )}
        </div>
        {!o.fresh && (
          <p className="muted">
            Lemon Squeezy stops processing payments on March 31, 2027. Move your keys here so your app keeps working, and sell new
            keys through your own payment provider.
          </p>
        )}
      </div>
      {o.lists.map(([title, steps]) => (
        <Checklist key={title} title={title} steps={steps} />
      ))}
    </div>
  );
}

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

// What needs attention before anything else: a self-hosted instance without APP_URL, the trial, license checks stopping.
export function Notices({ t, c, trial }: { t: Tenant; c: Counts; trial: boolean }) {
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
