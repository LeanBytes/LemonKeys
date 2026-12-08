// Events from the seller's own Stripe account: issue keys on checkout, expire or disable them later.
import type { Tenant } from "@/lib/auth";
import { q } from "@/lib/db";
import { handleTenantStripeWebhook } from "@/lib/issuing";

export async function POST(req: Request, ctx: RouteContext<"/api/webhooks/stripe/[tenant]">) {
  const { tenant } = await ctx.params;
  const [t] = await q<Tenant>("select * from tenants where id = $1", [tenant]);
  if (!t?.stripe_webhook_secret) return new Response("stripe not connected", { status: 404 });
  try {
    await handleTenantStripeWebhook(t, await req.text(), req.headers.get("stripe-signature") ?? "");
  } catch (e) {
    if ((e as { type?: string }).type === "StripeSignatureVerificationError") {
      return new Response("invalid signature", { status: 400 });
    }
    throw e; // 500 makes Stripe retry
  }
  return new Response("ok");
}
