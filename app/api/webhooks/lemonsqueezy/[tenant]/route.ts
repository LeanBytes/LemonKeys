// license_key_created / license_key_updated from the seller's Lemon Squeezy store (parallel-run mode).
import { q } from "@/lib/db";
import { syncLemonSqueezyKey, verifyLemonSqueezySignature } from "@/lib/lemonsqueezy";

export async function POST(req: Request, ctx: RouteContext<"/api/webhooks/lemonsqueezy/[tenant]">) {
  const { tenant } = await ctx.params;
  const raw = await req.text();
  const [t] = await q("select ls_webhook_secret from tenants where id = $1", [tenant]);
  if (!t || !verifyLemonSqueezySignature(raw, req.headers.get("x-signature"), t.ls_webhook_secret)) {
    return new Response("invalid signature", { status: 401 });
  }
  const event = JSON.parse(raw);
  // Re-reads the key from the LS API (payload lacks variant names), so retries and duplicates are harmless.
  if (event.data?.type === "license-keys") {
    await syncLemonSqueezyKey(tenant, Number(event.data.id), event.data.attributes?.test_mode === true);
  }
  return new Response("ok");
}
