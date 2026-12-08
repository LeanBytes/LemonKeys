import Link from "next/link";
import { GRACE_DAYS, PLANS } from "@/lib/billing";
import { pageMeta } from "@/lib/site";
import { Article, Faq } from "../content";

const TITLE = "LemonKeys pricing: from €5/month, or free to self-host";
const LEAD =
  "Hosted plans are priced by the number of license keys you store: €5/month up to 1,000 keys, €20/month up to 10,000 keys, €100/month unlimited. Every plan includes the one-click Lemon Squeezy import, the compatible License API, webhooks and Stripe key issuing. Self-hosting is free.";

export const metadata = pageMeta("/pricing", TITLE, LEAD);

export default function Pricing() {
  return (
    <Article path="/pricing" title={TITLE} lead={LEAD}>
      <table>
        <thead>
          <tr>
            <th>Plan</th>
            <th>Price</th>
            <th>License keys</th>
          </tr>
        </thead>
        <tbody>
          {Object.values(PLANS).map((p) => (
            <tr key={p.name}>
              <td>{p.name}</td>
              <td>€{p.eur} per month</td>
              <td>{p.keys === Infinity ? "Unlimited" : `Up to ${p.keys.toLocaleString("en")}`}</td>
            </tr>
          ))}
          <tr>
            <td>Self-hosted</td>
            <td>Free</td>
            <td>
              Unlimited, on your own server (<Link href="/docs/self-hosting">guide</Link>)
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        Prices exclude VAT and sales tax. Checkout, invoices and tax are handled by Stripe Managed Payments. Plans are monthly and
        can be changed or cancelled any time from the dashboard.
      </p>

      <h2>Every plan includes</h2>
      <ul>
        <li>One-click import of keys, activations, customers and product variants from Lemon Squeezy</li>
        <li>The Lemon Squeezy-compatible License API: activate, validate, deactivate</li>
        <li>Lemon Squeezy webhooks for running both services in parallel</li>
        <li>New keys from your Stripe Managed Payments checkouts, emailed to buyers</li>
        <li>Unlimited activations and API calls</li>
      </ul>

      <Faq
        items={[
          [
            "What counts as a license key?",
            "Every key stored in your account, whatever its status: active, inactive, expired or disabled. Activations and API calls are not counted.",
          ],
          [
            "Is there a free trial?",
            "No. Hosted plans start at €5 per month. If you want to try LemonKeys for free, run the open-source version on your own machine with Docker.",
          ],
          [
            "What happens when I go over my plan's key limit?",
            `New keys from Lemon Squeezy webhooks and Stripe checkouts are always stored, so no buyer loses a key. You get ${GRACE_DAYS} days to upgrade; after that, the License API rejects your keys until you do.`,
          ],
          [
            "What happens if I cancel?",
            `Your keys keep validating for ${GRACE_DAYS} days after the subscription ends. After that, license checks for your keys fail, so move to another plan or to a self-hosted instance first.`,
          ],
        ]}
      />
    </Article>
  );
}
