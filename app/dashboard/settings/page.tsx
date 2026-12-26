import type { ReactNode } from "react";
import { Flash, one } from "@/components/ui";
import { requireTenant } from "@/lib/auth";
import { billingEnabled } from "@/lib/billing";
import { connectionsOf } from "@/lib/sales";
import { counts, DangerZone, EmailSettings, Payments, PlanPicker, ProductList, products } from "../parts";

export const metadata = { title: "Settings", robots: { index: false } };

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-6">
      <h2 className={`font-semibold ${note ? "mb-1" : "mb-4"}`}>{title}</h2>
      {note && <p className="muted mb-4">{note}</p>}
      {children}
    </section>
  );
}

export default async function Settings({ searchParams }: PageProps<"/dashboard/settings">) {
  const t = await requireTenant();
  const msg = one((await searchParams).msg);
  const c = await counts(t.id);
  const conns = await connectionsOf(t.id);
  // The Lemon Squeezy connection is on the Migration page.
  return (
    <div className="space-y-8">
      <Flash msg={msg} />
      <h1 className="text-2xl font-bold">Settings</h1>
      <Section id="payments" title="Payment providers">
        <Payments t={t} conns={conns} />
      </Section>
      <Section id="products" title="Products" note="What new keys are issued as.">
        <ProductList products={await products(t.id)} conns={conns} />
      </Section>
      <Section id="email" title="Key email" note="Sent with every new key.">
        <EmailSettings t={t} />
      </Section>
      {billingEnabled && (
        <Section id="plan" title="Plan">
          <PlanPicker t={t} valid={c.valid} />
        </Section>
      )}
      <DangerZone />
    </div>
  );
}
