// Machine-readable pricing for AI agents comparing tools, generated from the same PLANS as the pricing page.
import { GRACE_DAYS, PLANS } from "@/lib/billing";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  const plans = Object.values(PLANS)
    .map((p) => `## ${p.name}\n- Price: €${p.eur}/month, billed monthly, excluding VAT\n- License keys: ${p.keys === Infinity ? "unlimited" : `up to ${p.keys.toLocaleString("en")}`}\n- Activations and API calls: unlimited`)
    .join("\n\n");
  const body = `# Pricing: LemonKeys

${plans}

## Self-hosted
- Price: free (AGPL-3.0), you run Docker and Postgres
- License keys: unlimited

## Notes
- Every plan includes the one-click Lemon Squeezy import, the Lemon Squeezy-compatible License API, webhooks and Stripe key issuing.
- No free tier or trial for the hosted service.
- Over the limit or unpaid: ${GRACE_DAYS}-day grace period, then the License API rejects the account's keys.
- Details: ${SITE_URL}/pricing
`;
  return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
