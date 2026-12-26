import { redirect } from "next/navigation";
import Link from "next/link";
import { Flash, one } from "@/components/ui";
import { requireTenant, type Tenant } from "@/lib/auth";
import { billingEnabled, capOf, isPlan, keysLabel, PLANS } from "@/lib/billing";
import { chooseStart } from "./actions";
import { Notices, onboarding, OnboardingPage } from "./onboarding";
import type { Counts } from "./parts";

export const metadata = { title: "Dashboard", robots: { index: false } };

// The dashboard asks a new account one question, then walks it through the onboarding it picked. Once every step is
// done, it shows the overview. Migrating has a page of its own that stays in the menu: saving its last step there stays
// there, instead of jumping to the overview.
export default async function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  const t = await requireTenant();
  const msg = one((await searchParams).msg);
  const o = await onboarding(t);
  if (!o.picked && !o.hasData) return <Choice msg={msg} />;
  if (o.done) return <Overview t={t} c={o.c} msg={msg} trial={o.trial} />;
  if (!o.fresh) redirect(`/dashboard/migration${msg ? `?msg=${encodeURIComponent(msg)}` : ""}`);
  return <OnboardingPage o={o} msg={msg} />;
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
