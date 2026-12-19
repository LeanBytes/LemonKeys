// Machine-readable pricing for AI agents comparing tools, generated from the same PLANS as the pricing page.
import { GRACE_DAYS, PLANS, TRIAL_DAYS } from "@/lib/billing";
import { CONTACT_EMAIL, SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  const plans = Object.values(PLANS)
    .map((p) => `## ${p.name}\n- Price: €${p.eur}/month, billed monthly, excluding VAT\n- Valid license keys: up to ${p.keys.toLocaleString("en")}\n- Activations and API calls: unlimited`)
    .join("\n\n");
  const body = `# Pricing: LemonKeys

${plans}

## Custom
- More than ${PLANS.scale.keys.toLocaleString("en")} valid license keys: price on request, ${CONTACT_EMAIL}

## Self-hosted
- Price: free (AGPL-3.0), you run Docker and Postgres
- License keys: unlimited

## Notes
- Valid keys are keys that can still be activated or validated. Expired, disabled and test-mode keys are stored free.
- Free trial: ${TRIAL_DAYS} days, no card.
- Every plan includes the one-click Lemon Squeezy import, the Lemon Squeezy-compatible License API, webhooks and key issuing for Stripe, Paddle, Polar and Dodo Payments.
- Over the limit: keys keep validating; the plan moves up to the one that holds the keys, billed from the next renewal.
- Unpaid or cancelled, or no plan after the trial: keys keep validating for ${GRACE_DAYS} days, then the License API rejects them.
- Details: ${SITE_URL}/pricing
`;
  return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
