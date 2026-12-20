// Events from the seller's own payment provider: issue keys for purchases, expire or disable them later.
import { handleWebhook } from "@/lib/sales";

export async function POST(req: Request, ctx: RouteContext<"/api/webhooks/[provider]/[tenant]">) {
  const { provider, tenant } = await ctx.params;
  return handleWebhook(provider, tenant, req); // throws for a 500, so the provider retries
}
