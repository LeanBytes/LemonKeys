// Buyer-facing success page: Checkout redirects here with ?session_id={CHECKOUT_SESSION_ID}.
import Link from "next/link";
import { notFound } from "next/navigation";
import { one } from "@/components/ui";
import { hosted, type Tenant } from "@/lib/auth";
import { q } from "@/lib/db";
import { fulfillCheckout, tenantStripe } from "@/lib/issuing";

// The session id in the URL is the secret: keep it out of search results and Referer headers.
export const metadata = { title: "Your license key", robots: { index: false }, referrer: "no-referrer" as const };

export default async function Claim({ params, searchParams }: PageProps<"/claim/[tenant]">) {
  const { tenant } = await params;
  const sessionId = one((await searchParams).session_id);
  const [t] = await q<Tenant>("select * from tenants where id = $1", [tenant]);
  const stripe = t && tenantStripe(t);
  if (!stripe || !sessionId.startsWith("cs_")) notFound();
  const result = await fulfillCheckout(t, stripe, sessionId).catch(() => null);
  if (!result) notFound();

  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <p className="muted">{t.store_name ?? "Your purchase"}</p>
      <h1 className="mt-2 text-2xl font-bold">Thanks for your purchase!</h1>
      {result.pending ? (
        <p className="mt-6">Your payment is still processing. We&apos;ll email your license key as soon as it clears.</p>
      ) : result.keys.length === 0 ? (
        // Nothing in the purchase is linked to a LemonKeys product, so no key will follow by email either.
        <p className="mt-6">
          We couldn&apos;t find a license key for this purchase.{" "}
          {t.support_email ? (
            <>
              Please write to <a href={`mailto:${t.support_email}`}>{t.support_email}</a>.
            </>
          ) : (
            "Please contact the seller."
          )}
        </p>
      ) : (
        <ul className="mt-6 space-y-4">
          {result.keys.map((k) => (
            <li key={k.id} className="card">
              <p className="font-medium">
                {k.product_name}
                {k.variant_name && k.variant_name !== "Default" ? ` · ${k.variant_name}` : ""}
              </p>
              <p className="mt-2 break-all rounded-lg bg-zinc-100 p-3 font-mono text-lg select-all">{k.key}</p>
              <p className="muted mt-2">
                Activations: {k.activation_limit ?? "unlimited"}.{k.emailed_at && ` A copy is in your inbox (${k.customer_email}).`}
              </p>
            </li>
          ))}
        </ul>
      )}
      {hosted && (
        <p className="muted mt-12 text-xs">
          Delivered by LemonKeys · <Link href="/imprint">Imprint</Link> · <Link href="/privacy">Privacy</Link>
        </p>
      )}
    </main>
  );
}
