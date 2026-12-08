// LemonKeys' own subscriptions (hosted plans), billed through Stripe Managed Payments.
import { billingEnabled, handleBillingWebhook } from "@/lib/billing";

export async function POST(req: Request) {
  if (!billingEnabled) return new Response("billing disabled", { status: 404 });
  try {
    await handleBillingWebhook(await req.text(), req.headers.get("stripe-signature") ?? "");
  } catch (e) {
    if ((e as { type?: string }).type === "StripeSignatureVerificationError") {
      return new Response("invalid signature", { status: 400 });
    }
    throw e;
  }
  return new Response("ok");
}
