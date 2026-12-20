import Link from "next/link";
import { HerokuButton, JsonLd } from "@/components/ui";
import { GRACE_DAYS, keysLabel, PLAN_LINE, PLANS, TRIAL_DAYS } from "@/lib/billing";
import { API_BASE, HEROKU_DEPLOY_URL, MAINTENANCE, pageMeta, shareImage, SITE_URL, SOURCE_URL, SRC, SUMMARY, UPDATED, UPDATED_LABEL } from "@/lib/site";
import { Faq } from "./content";

const TITLE = "LemonKeys: keep your Lemon Squeezy license keys working";
const DESCRIPTION =
  `Lemon Squeezy shuts down March 31, 2027. Import every license key and activation in one click and change one hostname. Hosted from €${PLANS.starter.eur}/month, or self-host free.`;

export const metadata = { ...pageMeta("/", TITLE, DESCRIPTION), title: { absolute: TITLE } };

const AGPL = "https://www.gnu.org/licenses/agpl-3.0.html";

// The hero choice: self-hosting first, hosted highlighted. Each card states who runs updates and backups.
const CHOICES: { id: string; title: string; price: string; note: React.ReactNode; points: string[]; buttons: string[][] }[] = [
  {
    id: "self-hosted",
    title: "Hosted by you",
    price: "Free, open source",
    note: (
      <>
        AGPL-3.0. One Docker image plus Postgres.{" "}
        <a href={SOURCE_URL} className="underline hover:text-zinc-900">
          Source on GitHub
        </a>
      </>
    ),
    points: ["Every feature, no key limits", "Your domain, your data", "You handle hosting, updates and backups"],
    buttons: [
      [HEROKU_DEPLOY_URL, "Deploy to Heroku", "heroku"],
      ["/docs/self-hosting", "Self-hosting guide", "btn-light"],
    ],
  },
  {
    id: "hosted",
    title: "Hosted by us",
    price: `From €${PLANS.starter.eur}/month`,
    note: `Free for ${TRIAL_DAYS} days, then ${PLAN_LINE}, per month.`,
    points: ["Import and go live in minutes", `Your app calls ${API_BASE.replace("https://", "")}`, "We handle hosting, updates and backups"],
    buttons: [
      ["/login", "Import your keys", "btn-lemon"],
      ["/pricing", "Compare plans", "btn-light"],
    ],
  },
];

const STEPS = [
  [
    "Import in one click",
    "Paste a Lemon Squeezy API key. LemonKeys copies every license key with its activations, customers and product variants, and registers webhooks for keys sold later.",
  ],
  [
    "Change one hostname",
    "Ship an app update that calls api.lemonkeys.io instead of api.lemonsqueezy.com. Same paths, same parameters, same JSON. Devices activated on Lemon Squeezy keep validating.",
  ],
  [
    "Keep selling with your payment provider",
    "Connect your Stripe, Paddle, Polar or Dodo Payments account and link each product. Every paid checkout of a linked product gets a key with the product and variant IDs your app already checks, emailed to the buyer.",
  ],
];

const FEATURES = [
  ["Drop-in License API", "activate, validate and deactivate take the same fields and return the same JSON, including Lemon Squeezy's 404 and 422 error bodies and CORS headers."],
  ["Activations survive", "Instance IDs keep their original UUIDs, so the instance_id stored on your customers' devices still validates. Nobody re-activates."],
  ["Run both side by side", "Webhooks mirror new and updated Lemon Squeezy keys. Activations made on Lemon Squeezy are picked up the moment a device checks in with LemonKeys."],
  ["Keys from your checkout", "A paid checkout on Stripe, Paddle, Polar or Dodo Payments issues the key, emailed to the buyer and shown on your success page. Ended subscriptions expire it; full refunds of one-time purchases disable it."],
  ["Same IDs, same checks", "store_id, product_id and variant_id carry over, so the meta checks in app versions you already shipped keep passing."],
  ["Open source", "AGPL-3.0. Run it yourself with Docker and Postgres, or let us host it."],
];

const OPTIONS: [string, string, string, string][] = [
  ["Existing keys keep working", "Yes, imported through the API", "If you export and re-import them", "Depends on the import tooling"],
  ["Existing activations kept", "Yes, same instance IDs", "Only if you copy the instances", "Varies; buyers may need to re-activate"],
  ["Changes in your app", "Hostname only", "Calls to your own API", "New API or SDK"],
  ["New keys from your payment provider", "Built in", "You build the webhook handler", "Varies"],
  ["Self-hostable", "Yes, free (AGPL-3.0)", "Yes", "Varies"],
];

const FAQ: [string, string][] = [
  [
    "Will my Lemon Squeezy license keys stop working on March 31, 2027?",
    "Lemon Squeezy stops processing payments on March 31, 2027 and says customers may lose access to their license keys after that date. It has not announced a separate date for the License API, so plan for api.lemonsqueezy.com to stop answering. Keys imported into LemonKeys validate against api.lemonkeys.io instead.",
  ],
  [
    "Do my customers have to re-activate their licenses?",
    "No. LemonKeys imports every activation with its original instance ID, so the instance_id your app stored on a customer's device keeps validating after you switch the hostname.",
  ],
  [
    "What do I change in my app?",
    "Only the host: replace https://api.lemonsqueezy.com with https://api.lemonkeys.io. The /v1/licenses/activate, /v1/licenses/validate and /v1/licenses/deactivate endpoints take the same parameters and return the same JSON.",
  ],
  [
    "Is LemonKeys free?",
    `The self-hosted version is free and open source under the AGPL-3.0, with every feature and no limit on keys. The hosted version is free for ${TRIAL_DAYS} days, then costs ${PLAN_LINE}, per month.`,
  ],
  [
    "Should I use hosted or self-hosted LemonKeys?",
    "Choose hosted to import your keys and go live in minutes without running a server: we handle hosting, updates and backups. Choose self-hosted to run it free on your own server and domain, if you are happy to look after updates, backups and uptime yourself. Both run the same code and the same License API.",
  ],
  [
    "Can I run Lemon Squeezy and LemonKeys at the same time?",
    "Yes. The import registers Lemon Squeezy webhooks, so keys sold on Lemon Squeezy appear in LemonKeys right away. Activations made by older app versions on Lemon Squeezy are fetched the first time those devices check in with LemonKeys.",
  ],
  [
    "Does Stripe Managed Payments support license keys?",
    "No. Lemon Squeezy's migration docs state that Managed Payments doesn't deliver files, license keys, or download links. LemonKeys adds them: it listens to your Stripe checkouts and issues a key with the same product and variant IDs your Lemon Squeezy keys had.",
  ],
  [
    "Can I export license keys from Lemon Squeezy?",
    "Lemon Squeezy's documented export is an orders CSV, and it has no license key or activation columns. LemonKeys reads keys and activations through the Lemon Squeezy API instead, so nothing has to be exported by hand.",
  ],
  [
    "What happens if I stop paying or go over my plan?",
    `Going over your plan never stops your keys: your plan moves up to the one that fits, billed from your next renewal. If you stop paying, your keys keep validating for ${GRACE_DAYS} days, with a warning by email and in the dashboard. After that, the License API rejects them until a plan is active again. You can also move to the free self-hosted version at any time.`,
  ],
  [
    "Is LemonKeys affiliated with Lemon Squeezy, Stripe, Paddle, Polar or Dodo Payments?",
    "No. LemonKeys is an independent open-source project that implements the publicly documented Lemon Squeezy License API.",
  ],
];

const SCHEMA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${SITE_URL}/#webpage`,
      url: SITE_URL,
      name: TITLE,
      description: DESCRIPTION,
      inLanguage: "en",
      dateModified: UPDATED,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      about: { "@id": `${SITE_URL}/#software` },
      primaryImageOfPage: SITE_URL + shareImage("home").url,
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#software`,
      name: "LemonKeys",
      url: SITE_URL,
      description: SUMMARY,
      applicationCategory: "DeveloperApplication",
      applicationSubCategory: "License key management",
      operatingSystem: "Web; self-hosted on Linux, macOS or Windows with Docker",
      featureList: FEATURES.map(([name]) => name),
      softwareHelp: { "@type": "CreativeWork", url: `${SITE_URL}/docs` },
      license: AGPL,
      publisher: { "@id": `${SITE_URL}/#org` },
      offers: [
        ...Object.values(PLANS).map((p) => ({
          "@type": "Offer",
          name: `${p.name} (hosted)`,
          description: `Hosted LemonKeys with up to ${keysLabel(p.keys)}`,
          price: p.eur,
          priceCurrency: "EUR",
          priceSpecification: { "@type": "UnitPriceSpecification", price: p.eur, priceCurrency: "EUR", billingDuration: "P1M" },
          url: `${SITE_URL}/pricing`,
        })),
        {
          "@type": "Offer",
          name: "Self-hosted",
          description: "Open source under the AGPL-3.0, every feature, unlimited keys",
          price: 0,
          priceCurrency: "EUR",
          url: `${SITE_URL}/docs/self-hosting`,
        },
      ],
    },
    {
      "@type": "SoftwareSourceCode",
      name: "LemonKeys",
      codeRepository: SOURCE_URL,
      license: AGPL,
      programmingLanguage: "TypeScript",
      runtimePlatform: "Node.js",
      targetProduct: { "@id": `${SITE_URL}/#software` },
    },
  ],
};

export default function Home() {
  if (MAINTENANCE) return <h1 className="py-32 text-center text-2xl font-bold">Coming soon.</h1>;
  return (
    <>
      <JsonLd data={SCHEMA} />
      <section className="bg-gradient-to-b from-lemon-50 to-white">
        <div className="mx-auto max-w-6xl px-6 pt-14 pb-16">
          <div className="flex flex-wrap gap-2 text-sm font-medium">
            <Link href="/lemon-squeezy-shutdown" className="rounded-full bg-lemon-200 px-3 py-1 hover:bg-lemon-100">
              Lemon Squeezy stops processing payments on March 31, 2027 →
            </Link>
            <a href={SOURCE_URL} className="rounded-full bg-white px-3 py-1 ring-1 ring-zinc-200 hover:ring-zinc-400">
              Open source · AGPL-3.0
            </a>
          </div>

          <div className="mt-8 grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <h1 className="text-5xl font-bold tracking-tight text-balance sm:text-6xl">Keep your Lemon Squeezy license keys working</h1>
              <p className="mt-6 text-lg leading-8 text-zinc-700">
                Import every license key and activation in one click. Your app changes one hostname, your customers re-activate
                nothing, and new keys come from Stripe, Paddle, Polar or Dodo Payments. Self-host it for free, or let us run it.
              </p>
            </div>
            <figure>
              <figcaption className="text-sm font-medium text-zinc-600">The only change in your app</figcaption>
              <pre className="mt-2 overflow-x-auto rounded-xl bg-zinc-950 p-5 text-sm leading-7 text-zinc-100">
                <code>
                  <span className="text-red-300">- POST https://api.lemonsqueezy.com/v1/licenses/validate</span>
                  {"\n"}
                  <span className="text-green-300">+ POST {API_BASE}/v1/licenses/validate</span>
                  {"\n\n"}
                  <span className="text-zinc-400">
                    {"  license_key=38b1460a-5104-4067-a91d-77b872934d51\n  instance_id=f90ec370-fd83-46a5-8bbd-44a241e78665"}
                  </span>
                </code>
              </pre>
              <p className="muted mt-2">
                Same paths, parameters and JSON. <Link href="/docs/license-api" className="underline">License API reference</Link>
              </p>
            </figure>
          </div>

          <h2 className="mt-14 text-sm font-semibold tracking-wide text-zinc-500 uppercase">
            Self-hosted or hosted: same code, same License API
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {CHOICES.map(({ id, title, price, note, points, buttons }) => (
              <section
                key={id}
                aria-labelledby={id}
                className={`card flex flex-col ${id === "hosted" ? "border-transparent shadow-sm ring-2 ring-lemon-400" : ""}`}
              >
                <h3 id={id} className="text-lg font-semibold">
                  {title}
                </h3>
                <p className="mt-1 text-3xl font-bold tracking-tight">{price}</p>
                <p className="muted mt-1">{note}</p>
                <ul className="mt-5 space-y-2 text-sm text-zinc-700">
                  {points.map((point) => (
                    <li key={point} className="flex gap-2">
                      <span aria-hidden className="font-bold text-lemon-500">
                        ✓
                      </span>
                      {point}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto grid grid-cols-2 gap-3 pt-6">
                  {buttons.map(([href, label, style]) =>
                    style === "heroku" ? (
                      <HerokuButton key={label} href={href} className="w-full" />
                    ) : (
                      <Link key={label} href={href} className={`${style} w-full`}>
                        {label}
                      </Link>
                    ),
                  )}
                </div>
              </section>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 pt-16">
        <h2 className="text-3xl font-bold tracking-tight">What is LemonKeys?</h2>
        <p className="mt-4 text-lg leading-8 text-zinc-700">
          LemonKeys is an open-source license key server that implements the Lemon Squeezy License API. It imports your Lemon Squeezy
          license keys and activations, answers activate, validate and deactivate calls with the same JSON, and issues new keys for
          Stripe, Paddle, Polar and Dodo Payments checkouts. Run it yourself for free, or use the hosted service from
          €{PLANS.starter.eur} a month.
          Not on Lemon Squeezy? It also issues keys for new apps:{" "}
          <Link href="/license-key-management" className="underline">
            license key management for apps you sell with Stripe, Paddle, Polar or Dodo Payments
          </Link>
          .
        </p>
        <p className="muted mt-2">
          Updated <time dateTime={UPDATED}>{UPDATED_LABEL}</time>
        </p>
      </section>

      <section className="mx-auto max-w-3xl px-6 py-16">
        <h2 className="text-3xl font-bold tracking-tight">What happens to Lemon Squeezy license keys?</h2>
        <p className="mt-4 text-lg leading-8 text-zinc-700">
          Lemon Squeezy{" "}
          <a className="underline" href={SRC.blog}>
            stops processing payments on March 31, 2027
          </a>
          , and its successor, Stripe Managed Payments,{" "}
          <a className="underline" href={SRC.migration}>
            “doesn’t deliver files, license keys, or download links.”
          </a>{" "}
          Lemon Squeezy warns that customers{" "}
          <a className="underline" href={SRC.fulfillment}>
            “may lose access to their license keys”
          </a>{" "}
          after the deadline. Every app that validates keys against api.lemonsqueezy.com needs a new home for them.{" "}
          <Link href="/lemon-squeezy-shutdown" className="underline">
            Read the full timeline
          </Link>
          .
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-8">
        <h2 className="text-3xl font-bold tracking-tight">How to migrate Lemon Squeezy license keys</h2>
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
          Step by step, with code for JavaScript, Swift and Python:{" "}
          <Link href="/migrate-from-lemon-squeezy" className="underline">
            the Lemon Squeezy migration guide
          </Link>
          .
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-3xl font-bold tracking-tight">A Lemon Squeezy-compatible license key server</h2>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {FEATURES.map(([title, text]) => (
            <div key={title}>
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-2 text-zinc-600">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-8">
        <h2 className="text-3xl font-bold tracking-tight">Your options for license keys after Lemon Squeezy</h2>
        <div className="copy mt-6 overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th />
                <th>LemonKeys</th>
                <th>Build it yourself</th>
                <th>Another licensing service</th>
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

      <div className="copy mx-auto max-w-3xl px-6 py-16">
        <Faq items={FAQ} />
      </div>
    </>
  );
}
