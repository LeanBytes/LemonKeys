import Link from "next/link";
import { JsonLd } from "@/components/ui";
import { API_BASE, pageMeta, SRC } from "@/lib/site";
import { Article, Faq, Sources } from "../content";

const TITLE = "How to migrate Lemon Squeezy license keys without re-activating customers";
const LEAD =
  "To migrate Lemon Squeezy license keys, import them together with their activations through the Lemon Squeezy API, point your app's License API calls at the new host, and run both until Lemon Squeezy shuts down on March 31, 2027. With LemonKeys that is one API key, one hostname change and, for new sales, one connection to Stripe, Paddle, Polar or Dodo Payments.";

export const metadata = pageMeta("/migrate-from-lemon-squeezy", TITLE, LEAD);

const STEPS: [string, React.ReactNode][] = [
  [
    "Create a LemonKeys account",
    <>
      <Link href="/login">Sign up</Link> and pick a plan that fits your number of keys, or{" "}
      <Link href="/docs/self-hosting">run LemonKeys yourself</Link>.
    </>,
  ],
  [
    "Create a Lemon Squeezy API key",
    <>
      In Lemon Squeezy, open <a href="https://app.lemonsqueezy.com/settings/api">Settings → API</a> and create a key in live
      mode. A key only sees its own mode, so for your test-mode keys create a test-mode key too: both sync side by side.
      Lemon Squeezy API keys are valid for one year.
    </>,
  ],
  [
    "Import your keys",
    <>
      Paste the API key in the LemonKeys dashboard and choose Import keys. LemonKeys copies every license key with its status,
      activation limit and expiry date, every activation with its original instance ID, the customer name and email, and the
      product and variant names and IDs. It also registers a webhook in each store so keys sold from now on arrive automatically.
    </>,
  ],
  [
    "Change the hostname in your app",
    <>
      Replace <code>https://api.lemonsqueezy.com</code> with <code>{API_BASE}</code> wherever your app calls{" "}
      <code>/v1/licenses/activate</code>, <code>/v1/licenses/validate</code> or <code>/v1/licenses/deactivate</code>. Nothing
      else changes; see the examples below.
    </>,
  ],
  [
    "Ship the update early and run both",
    <>
      Users update slowly, so ship the new hostname well before March 31, 2027. Until then, old app versions keep talking to Lemon
      Squeezy and new ones to LemonKeys. Activations that old versions create on Lemon Squeezy are picked up the first time the
      device checks in with LemonKeys.
    </>,
  ],
  [
    "Connect your payment provider for new sales",
    <>
      Lemon Squeezy&apos;s migration tool turns{" "}
      <a href={SRC.faq}>each Lemon Squeezy variant into its own Stripe product</a>; on Paddle, Polar or Dodo Payments you create the
      products yourself. Connect your account in LemonKeys and link each product to its imported variant: new purchases get keys
      with the same product and variant IDs, emailed to the buyer.{" "}
      <Link href="/stripe-managed-payments-license-keys">How key issuing works</Link>.
    </>,
  ],
  [
    "Disconnect Lemon Squeezy after the shutdown",
    <>Once Lemon Squeezy has stopped, disconnect it in the dashboard. Every imported key keeps working.</>,
  ],
];

const CODE: [string, string][] = [
  [
    "JavaScript / TypeScript",
    `const res = await fetch("${API_BASE}/v1/licenses/validate", { // was https://api.lemonsqueezy.com
  method: "POST",
  headers: { Accept: "application/json" },
  body: new URLSearchParams({ license_key: key, instance_id: instanceId }),
});
const { valid, meta } = await res.json();`,
  ],
  [
    "Swift",
    `var request = URLRequest(url: URL(string: "${API_BASE}/v1/licenses/validate")!) // was api.lemonsqueezy.com
request.httpMethod = "POST"
request.setValue("application/json", forHTTPHeaderField: "Accept")
request.httpBody = "license_key=\\(key)&instance_id=\\(instanceID)".data(using: .utf8)
let (data, _) = try await URLSession.shared.data(for: request)`,
  ],
  [
    "Python",
    `import requests

r = requests.post(
    "${API_BASE}/v1/licenses/validate",  # was https://api.lemonsqueezy.com
    headers={"Accept": "application/json"},
    data={"license_key": key, "instance_id": instance_id},
)
valid = r.json()["valid"]`,
  ],
];

export default function Migrate() {
  return (
    <Article path="/migrate-from-lemon-squeezy" title={TITLE} lead={LEAD}>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "HowTo",
          name: TITLE,
          description: LEAD,
          step: STEPS.map(([name], i) => ({ "@type": "HowToStep", position: i + 1, name })),
        }}
      />
      <h2>Migration steps</h2>
      <ol>
        {STEPS.map(([name, text]) => (
          <li key={name}>
            <strong>{name}.</strong> {text}
          </li>
        ))}
      </ol>

      <h2>What changes in your code</h2>
      <p>Only the host. These are complete validate calls; activate and deactivate change the same way.</p>
      {CODE.map(([lang, code]) => (
        <div key={lang}>
          <h3>{lang}</h3>
          <pre>
            <code>{code}</code>
          </pre>
        </div>
      ))}
      <p>
        If you use a Lemon Squeezy SDK or a wrapper with a configurable base URL, set it to <code>{API_BASE}</code>. The{" "}
        <Link href="/docs/license-api">API reference</Link> lists every parameter and error.
      </p>

      <h2>Timeline</h2>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>What happens</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>November 16, 2026</td>
            <td>Lemon Squeezy closes new store sign-ups.</td>
          </tr>
          <tr>
            <td>December 2, 2026</td>
            <td>Lemon Squeezy&apos;s migration tooling to Stripe Managed Payments opens.</td>
          </tr>
          <tr>
            <td>Mid-January 2027</td>
            <td>Latest recommended start of the Stripe migration, which takes four to eight weeks.</td>
          </tr>
          <tr>
            <td>March 31, 2027</td>
            <td>Lemon Squeezy stops processing transactions, including subscription renewals.</td>
          </tr>
        </tbody>
      </table>

      <h2>Checklist</h2>
      <ul>
        <li>All keys and activations imported; counts match your Lemon Squeezy dashboard</li>
        <li>App update with the new hostname shipped to every platform</li>
        <li>Products at your payment provider linked to their Lemon Squeezy variants</li>
        <li>Test purchase in test mode or the sandbox issues and emails a key</li>
        <li>Your website&apos;s license links and support docs updated</li>
      </ul>

      <Faq
        items={[
          [
            "Do customers need new license keys?",
            "No. Keys keep their exact value, and activations keep their instance IDs, so customers keep using the key from their original Lemon Squeezy receipt.",
          ],
          [
            "What if a customer activates on Lemon Squeezy after I imported?",
            "The Lemon Squeezy webhook brings in new and changed keys, and an activation LemonKeys hasn't seen yet is fetched from Lemon Squeezy the first time that device validates. You can also re-run the import at any time; it is idempotent.",
          ],
          [
            "Can I test the migration first?",
            "Yes. Import with a Lemon Squeezy test-mode API key, point a debug build at LemonKeys, and activate, validate and deactivate a test key. Then add your live-mode key: test and live keys sync side by side, so the test keys your app's tests use keep working, free. Check a key in the dashboard compares any imported key with Lemon Squeezy's answer, field by field.",
          ],
          [
            "Does this work for subscription licenses?",
            "Yes. Imported subscription keys keep their Lemon Squeezy status until Lemon Squeezy stops. Keys issued from new subscriptions expire when the subscription ends.",
          ],
        ]}
      />
      <Sources
        links={[
          ["Lemon Squeezy: Saying goodbye to Lemon Squeezy (Nov 16, 2026)", SRC.blog],
          ["Lemon Squeezy docs: Migration and key dates", SRC.migration],
          ["Lemon Squeezy docs: Migration FAQ", SRC.faq],
          ["Lemon Squeezy docs: License API", SRC.licenseApi],
        ]}
      />
    </Article>
  );
}
