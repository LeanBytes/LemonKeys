// https://llmstxt.org: a plain-text map of the site for AI assistants.
import { source } from "@/lib/docs";
import { PLANS, TRIAL_DAYS } from "@/lib/billing";
import { API_BASE, PAGES, SITE_URL, SOURCE_URL, SUMMARY } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  const body = `# LemonKeys

> ${SUMMARY}

## Facts
- Lemon Squeezy stops processing payments on March 31, 2027; Stripe Managed Payments, its successor, has no license keys.
- LemonKeys implements the Lemon Squeezy License API: POST ${API_BASE}/v1/licenses/activate, /validate, /deactivate with the same parameters and JSON.
- Imported activations keep their instance IDs, so customers don't re-activate.
- After the import, a ready-made prompt lets a coding assistant (Claude Code, Cursor, Codex) switch the app to LemonKeys; it needs no secrets: ${SITE_URL}/docs/ai-assistant.md
- New keys are issued from Stripe (checkout.session.completed), Paddle (transaction.completed), Polar (order.paid) and Dodo Payments (payment.succeeded, subscription.active) checkouts with the original Lemon Squeezy product and variant IDs.
- Apps that never used Lemon Squeezy work too: connect Stripe (Checkout or Payment Links, with or without Managed Payments), Paddle, Polar or Dodo Payments, add products linked to the provider's products, and call the License API: ${SITE_URL}/license-key-management
- Keys are looked up across all sellers, as on Lemon Squeezy: apps must check meta.product_id (or meta.store_id) against their own IDs.
- Two ways to run it, same code and API: hosted by LemonKeys (${TRIAL_DAYS}-day free trial, then from €${PLANS.starter.eur}/month by valid keys, no servers to run) or self-hosted for free (AGPL-3.0, Docker + Postgres, you run updates and backups).
- Self-hosting: one-click "Deploy to Heroku" (Basic dyno + Heroku Postgres Essential-0, about $12/month) or Docker Compose. One 324 MB image; the app uses about 100 MB RAM and answers its first license check about 1.3 s after a cold start (measured November 2026).
- Pricing: ${SITE_URL}/pricing.md. Source code (AGPL-3.0): ${SOURCE_URL}

## Pages
${PAGES.map((p) => `- [${p.title}](${SITE_URL}${p.path}): ${p.summary}`).join("\n")}

## Docs
Every docs page is also plain Markdown at its URL plus ".md"; all of them at once: ${SITE_URL}/llms-full.txt
${source
  .getPages()
  .map((p) => `- [${p.data.title}](${SITE_URL}${p.url}.md): ${p.data.description ?? ""}`)
  .join("\n")}
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
