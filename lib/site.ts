import type { Metadata } from "next";

// Canonical URLs always point at the hosted site, so self-hosted copies never compete in search.
export const SITE_URL = "https://lemonkeys.io";
export const API_BASE = "https://api.lemonkeys.io";
export const SOURCE_URL = "https://github.com/LeanBytes/lemonkeys";
export const RAW_URL = `${SOURCE_URL.replace("github.com", "raw.githubusercontent.com")}/main`; // files self-hosters download
export const IMAGE = `ghcr.io/${SOURCE_URL.split("github.com/")[1].toLowerCase()}`; // published by .github/workflows/docker-image.yml
// One-click self-hosting; reads app.json + heroku.yml from the repo root.
export const HEROKU_DEPLOY_URL = `https://www.heroku.com/deploy?template=${SOURCE_URL}`;
// MAINTENANCE=1: a holding page replaces the home page and the site's links. Sign-in, dashboard, docs, legal pages, buyer
// pages, the License API and webhooks keep working. Read at build time, so switching it needs a redeploy.
export const MAINTENANCE = process.env.MAINTENANCE === "1";
export const UPDATED = "2026-11-27";
export const UPDATED_LABEL = "November 27, 2026";

export const SUMMARY =
  "LemonKeys keeps Lemon Squeezy license keys working after Lemon Squeezy shuts down on March 31, 2027. It imports every key and activation in one click, answers the same License API (activate, validate, deactivate) so apps only change the hostname, and issues new keys from Stripe Managed Payments checkouts. Open source (AGPL-3.0), self-hostable, or hosted from €5/month.";

// Website pages, for the sitemap and llms.txt (docs pages come from lib/docs.ts).
export const PAGES = [
  { path: "/", title: "LemonKeys: keep your Lemon Squeezy license keys working", summary: "Product overview, how the migration works, FAQ." },
  {
    path: "/lemon-squeezy-shutdown",
    title: "Lemon Squeezy is shutting down: what happens to your license keys",
    summary: "Shutdown dates, what Stripe Managed Payments does and doesn't migrate, and your options for license keys.",
  },
  {
    path: "/migrate-from-lemon-squeezy",
    title: "How to migrate Lemon Squeezy license keys",
    summary: "Step-by-step migration with code samples; customers keep their activations.",
  },
  {
    path: "/stripe-managed-payments-license-keys",
    title: "License keys for Stripe Managed Payments",
    summary: "Issue license keys from Stripe Managed Payments checkouts, keeping Lemon Squeezy product and variant IDs.",
  },
  { path: "/pricing", title: "Pricing", summary: "Hosted plans by number of keys; self-hosting is free." },
] as const;

export function pageMeta(path: string, title: string, description: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: "LemonKeys", type: "website", locale: "en_US" },
    twitter: { card: "summary_large_image", title, description },
  };
}

// Primary sources cited on the site (fetched 2026-11-27).
export const SRC = {
  blog: "https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy",
  migration: "https://docs.lemonsqueezy.com/migration",
  fulfillment: "https://docs.lemonsqueezy.com/migration/digital-fulfillment",
  faq: "https://docs.lemonsqueezy.com/migration/faq",
  comparison: "https://docs.lemonsqueezy.com/migration/comparison",
  affiliates: "https://docs.lemonsqueezy.com/migration/affiliates",
  exportOrders: "https://docs.lemonsqueezy.com/help/orders/exporting-orders",
  licenseApi: "https://docs.lemonsqueezy.com/api/license-api",
  managedPayments: "https://docs.stripe.com/payments/managed-payments",
  managedPaymentsSetup: "https://docs.stripe.com/payments/managed-payments/set-up",
};
