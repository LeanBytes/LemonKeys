// Landing page for developers who need license keys and never used Lemon Squeezy. The home page serves Lemon Squeezy sellers.
import Link from "next/link";
import { JsonLd } from "@/components/ui";
import { PLAN_LINE, PLANS, TRIAL_DAYS } from "@/lib/billing";
import { API_BASE, pageMeta, SITE_URL, SOURCE_URL, UPDATED, UPDATED_LABEL } from "@/lib/site";
import { Faq } from "../content";

const PATH = "/license-key-management";
const TITLE = "License key management for apps sold with Stripe, Paddle, Polar or Dodo Payments";
const DESCRIPTION = `Issue, activate and validate license keys for desktop apps, plugins and CLIs. Link a product on Stripe, Paddle, Polar or Dodo Payments and every paid checkout gets a key by email. Open source; hosted from €${PLANS.starter.eur}/month.`;

export const metadata = pageMeta(PATH, TITLE, DESCRIPTION, "license-key-management");

const STEPS = [
  ["Connect your payment provider", "Paste an API key from Stripe, Paddle, Polar or Dodo Payments. LemonKeys registers a webhook and follows your checkouts."],
  [
    "Add your products",
    "Pick the product each one is sold as at your payment provider, how many devices a key may activate and how many days it stays valid. Every paid checkout of a linked product gets a key, emailed to the buyer and, if you like, shown on your success page.",
  ],
  [
    "Call the License API",
    "Your app activates the key on first launch and stores the instance ID it gets back. Later launches validate it and check that meta.product_id is your product's ID; signing out deactivates it.",
  ],
];

const FEATURES = [
  ["Activation limits", "A key activates on as many devices as its product allows. Customers free a device by deactivating, and you can remove activations in the dashboard."],
  ["Subscriptions and refunds", "When a subscription ends, its key expires. A full refund of a one-time purchase disables the key."],
  ["Keys by email", "Sent under your store name with your support address as reply-to, with a subject and text you write."],
  ["Keys by hand", "Issue keys for support cases, giveaways or press. Disable a key or change its activation limit at any time."],
  ["Lemon Squeezy-compatible", "The License API matches Lemon Squeezy's, so code and tutorials written for it work once you change the hostname."],
  ["Open source, hosted in the EU", "AGPL-3.0: self-host it free with Docker and Postgres. The hosted service runs in Frankfurt, Germany, with a data processing agreement."],
];

const OPTIONS: [string, string, string, string, string][] = [
  ["Payments", "Your Stripe, Paddle, Polar or Dodo Payments account", "Your payment provider", "Move to the platform", "Your provider, through an integration"],
  ["Work in your app", "Three HTTPS calls", "Three HTTPS calls and the server behind them", "The platform's license API", "The service's API or SDK"],
  ["Key emails, subscription ends, refunds", "Built in", "You build them", "Built in", "Varies"],
  ["Self-hostable", "Yes, free (AGPL-3.0)", "Yes", "Usually not", "Varies"],
  ["Cost", `Free self-hosted, hosted from €${PLANS.starter.eur}/month`, "Your time and hosting", "A share of every sale", "Varies"],
];

const FAQ: [string, string][] = [
  [
    "How do I add license keys to my app?",
    "Connect your Stripe, Paddle, Polar or Dodo Payments account in LemonKeys and add a product linked to the product you sell there, so every paid checkout issues a key and emails it to the buyer. In your app, send the key and a device name to POST /v1/licenses/activate on first launch and store the instance ID you get back. On later launches, call /v1/licenses/validate with both, and accept the key only if meta.product_id matches your product's ID from the dashboard.",
  ],
  [
    "Can Stripe generate license keys?",
    "No. Stripe takes the payment, and issuing a key is fulfillment, which Stripe leaves to you, usually in a webhook handler. LemonKeys is that handler: it listens to your checkouts, issues a key for each product you linked and emails it to the buyer.",
  ],
  [
    "What happens when a subscription ends or a buyer gets a refund?",
    "When a subscription ends, LemonKeys marks its key as expired. A full refund of a one-time purchase disables the key. In both cases validation answers valid: false, so your app can lock its paid features.",
  ],
  [
    "Does my app need to check which product a key is for?",
    "Yes. One License API answers for every seller's keys, as on Lemon Squeezy, so a key bought for another app validates too. Compare meta.product_id with your product's ID from the dashboard and reject any other key.",
  ],
  [
    "Can my app check licenses offline?",
    "Activation and validation are online HTTPS calls. A common approach is to store the last successful validation and check again every few days, so the app keeps working without a connection in between.",
  ],
  [
    "Do I need a Lemon Squeezy account?",
    "No. Lemon Squeezy compatibility only matters if you move keys from there. New apps connect Stripe, Paddle, Polar or Dodo Payments, add products in LemonKeys and call the License API.",
  ],
  [
    "Is LemonKeys open source?",
    "Yes, under the AGPL-3.0. Self-hosting is free, with every feature and no limit on keys: you run it with Docker and Postgres and look after updates and backups.",
  ],
  [
    "Where is the data stored?",
    "The hosted service runs in Frankfurt, Germany, and comes with a data processing agreement covering your customers' names and email addresses. Self-hosted, everything stays on your own server.",
  ],
  ["How much does LemonKeys cost?", `Self-hosting is free. The hosted service is free for ${TRIAL_DAYS} days, then costs ${PLAN_LINE}, per month.`],
];

const SCHEMA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${SITE_URL}${PATH}#webpage`,
      url: SITE_URL + PATH,
      name: TITLE,
      description: DESCRIPTION,
      inLanguage: "en",
      dateModified: UPDATED,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      about: { "@id": `${SITE_URL}/#software` },
    },
    // The full entry is on the home page; search engines read each page's graph on its own.
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#software`,
      name: "LemonKeys",
      url: SITE_URL,
      applicationCategory: "DeveloperApplication",
      applicationSubCategory: "License key management",
      operatingSystem: "Web; self-hosted on Linux, macOS or Windows with Docker",
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "LemonKeys", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: TITLE, item: SITE_URL + PATH },
      ],
    },
  ],
};

const ACTIVATE = `POST ${API_BASE}/v1/licenses/activate
  license_key=38b1460a-5104-4067-a91d-77b872934d51
  instance_name=Jane's MacBook`;

const ACTIVATED = `{ "activated": true,
  "license_key": { "status": "active",
    "activation_limit": 3, "activation_usage": 1, … },
  "instance": { "id": "47596ad9-a811-4ebf-…", … },
  "meta": { "product_id": 1000000042, … } }`;

export default function LicenseKeyManagement() {
  return (
    <>
      <JsonLd data={SCHEMA} />
      <section className="bg-gradient-to-b from-lemon-50 to-white">
        <div className="mx-auto max-w-6xl px-6 pt-14 pb-16">
          <div className="flex flex-wrap gap-2 text-sm font-medium">
            <a href={SOURCE_URL} className="rounded-full bg-white px-3 py-1 ring-1 ring-zinc-200 hover:ring-zinc-400">
              Open source · AGPL-3.0
            </a>
            <span className="rounded-full bg-white px-3 py-1 ring-1 ring-zinc-200">Hosted in Frankfurt, Germany</span>
          </div>

          <div className="mt-8 grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <h1 className="text-5xl font-bold tracking-tight text-balance sm:text-6xl">
                License key management for apps you sell with Stripe, Paddle, Polar or Dodo Payments
              </h1>
              <p className="mt-6 text-lg leading-8 text-zinc-700">
                Link your products on Stripe, Paddle, Polar or Dodo Payments and every paid checkout gets a license key, emailed to the buyer. Your app activates it on first launch and validates it
                after that, and LemonKeys enforces activation limits, expiry and refunds. Self-host it for free, or let us run it.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/login" className="btn-lemon">
                  Get started
                </Link>
                <Link href="/docs/license-api" className="btn-light">
                  License API reference
                </Link>
              </div>
            </div>
            <figure className="min-w-0">
              <figcaption className="text-sm font-medium text-zinc-600">Activate a key on a new device</figcaption>
              <pre className="mt-2 overflow-x-auto rounded-xl bg-zinc-950 p-5 text-sm leading-7 text-zinc-100">
                <code>
                  {ACTIVATE}
                  {"\n\n"}
                  <span className="text-green-300">{ACTIVATED}</span>
                </code>
              </pre>
              <p className="muted mt-2">Three endpoints: activate, validate and deactivate.</p>
            </figure>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 pt-16">
        <h2 className="text-3xl font-bold tracking-tight">What is a license key server?</h2>
        <p className="mt-4 text-lg leading-8 text-zinc-700">
          A license key server issues a unique key for each purchase and answers your app when it checks one. The app activates the
          key once per device and validates it on later launches. The server counts devices against the key&apos;s activation limit
          and rejects keys that have expired or been disabled, for example after a refund. LemonKeys is an open-source license key
          server that issues keys from your Stripe, Paddle, Polar or Dodo Payments checkouts.
        </p>
        <p className="muted mt-2">
          Updated <time dateTime={UPDATED}>{UPDATED_LABEL}</time>
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-3xl font-bold tracking-tight">How to add license keys to your app</h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="card">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-lemon-300 font-bold">{i + 1}</span>
              <h3 className="mt-4 text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-zinc-600">{text}</p>
            </li>
          ))}
        </ol>
        <p className="muted mt-4">
          Every endpoint, parameter and error: the <Link href="/docs/license-api" className="underline">License API reference</Link>.
          Setup per provider: <Link href="/docs/payment-providers" className="underline">Stripe, Paddle, Polar and Dodo Payments</Link>.
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-8">
        <h2 className="text-3xl font-bold tracking-tight">Everything a license key needs</h2>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {FEATURES.map(([title, text]) => (
            <div key={title}>
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-2 text-zinc-600">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 py-16">
        <h2 className="text-3xl font-bold tracking-tight">For apps sold outside the app stores</h2>
        <p className="mt-4 text-lg leading-8 text-zinc-700">
          Mac and Windows apps sold from your own website, Electron and Tauri apps, plugins and extensions, command-line tools:
          anything that can send an HTTPS request can check a key. CORS is open, so browser-based apps can call the API directly.
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-8">
        <h2 className="text-3xl font-bold tracking-tight">Ways to add license keys to your app</h2>
        <div className="copy mt-6 overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th />
                <th>LemonKeys</th>
                <th>Build it yourself</th>
                <th>Payment platform with built-in keys</th>
                <th>Licensing service</th>
              </tr>
            </thead>
            <tbody>
              {OPTIONS.map(([row, ...cells]) => (
                <tr key={row}>
                  <th>{row}</th>
                  {cells.map((c, i) => (
                    <td key={i}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 py-16">
        <h2 className="text-3xl font-bold tracking-tight">Pricing</h2>
        <p className="mt-4 text-lg leading-8 text-zinc-700">
          Self-hosting is free, with every feature and no limit on keys. The hosted service is free for {TRIAL_DAYS} days, then costs{" "}
          {PLAN_LINE}, per month, excluding VAT. <Link href="/pricing" className="underline">Compare plans</Link>
        </p>
        <aside className="mt-8 rounded-2xl bg-lemon-50 p-6 ring-1 ring-lemon-200">
          <p className="font-semibold">Selling with Lemon Squeezy today?</p>
          <p className="mt-1 text-zinc-700">
            Lemon Squeezy stops processing payments on March 31, 2027. LemonKeys imports your keys and activations in one click:{" "}
            <Link href="/" className="underline">
              keep your Lemon Squeezy license keys working
            </Link>
            .
          </p>
        </aside>
      </section>

      <div className="copy mx-auto max-w-3xl px-6 pb-8">
        <Faq items={FAQ} />
      </div>

      <div className="mx-auto max-w-3xl px-6 pb-16">
        <aside className="rounded-2xl bg-lemon-50 p-8 ring-1 ring-lemon-200">
          <p className="text-xl font-bold">Add license keys to your app</p>
          <p className="mt-2 text-zinc-700">Connect your payment provider, add a product, make three API calls.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/login" className="btn-lemon">
              Get started
            </Link>
            <Link href="/docs/self-hosting" className="btn-light">
              Self-host for free
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}
