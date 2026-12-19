import Link from "next/link";
import { GRACE_DAYS, PLANS, TRIAL_DAYS } from "@/lib/billing";
import { CONTACT_EMAIL, pageMeta } from "@/lib/site";
import { Article, Faq } from "../content";

const [starter, growth, scale] = Object.values(PLANS);
const n = (keys: number) => keys.toLocaleString("en");

const TITLE = `LemonKeys pricing: from €${starter.eur}/month, or free to self-host`;
const LEAD = `Hosted plans are priced by valid license keys, the keys that can still be activated or validated: €${starter.eur}/month up to ${n(starter.keys)}, €${growth.eur}/month up to ${n(growth.keys)}, €${scale.eur}/month up to ${n(scale.keys)}. Expired and disabled keys are stored free. Every plan includes the one-click Lemon Squeezy import, the compatible License API, webhooks and key issuing for Stripe, Paddle, Polar and Dodo Payments. Try it free for ${TRIAL_DAYS} days; self-hosting is free.`;

export const metadata = pageMeta("/pricing", TITLE, LEAD);

export default function Pricing() {
  return (
    <Article path="/pricing" title={TITLE} lead={LEAD}>
      <table>
        <thead>
          <tr>
            <th>Plan</th>
            <th>Price</th>
            <th>Valid license keys</th>
          </tr>
        </thead>
        <tbody>
          {Object.values(PLANS).map((p) => (
            <tr key={p.name}>
              <td>{p.name}</td>
              <td>€{p.eur} per month</td>
              <td>Up to {n(p.keys)}</td>
            </tr>
          ))}
          <tr>
            <td>Custom</td>
            <td>
              <a href={`mailto:${CONTACT_EMAIL}`}>Ask us</a>
            </td>
            <td>More than {n(scale.keys)}</td>
          </tr>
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
        <li>New keys from your Stripe, Paddle, Polar or Dodo Payments checkouts, emailed to buyers</li>
        <li>Unlimited activations and API calls</li>
      </ul>

      <Faq
        items={[
          [
            "What counts as a license key?",
            "Valid keys: keys that can still be activated or validated. Expired, disabled and test-mode keys stay in your account for free, and activations and API calls are not counted.",
          ],
          [
            "Is there a free trial?",
            `Yes, ${TRIAL_DAYS} days, without a card. Import your keys, compare them with Lemon Squeezy and test the License API, then pick the plan that fits. Self-hosting stays free.`,
          ],
          [
            "What happens when I go over my plan's key limit?",
            `Nothing stops. New keys from Lemon Squeezy webhooks and your payment provider's checkouts are always stored, and every key keeps validating. Your plan moves up to the one that holds your keys, billed from your next renewal, and we email you about it. Above ${n(scale.keys)} valid keys we agree on a price with you.`,
          ],
          [
            "What happens if I cancel or don't pay?",
            `Your keys keep validating for ${GRACE_DAYS} days after the plan ends, or after the trial if you never picked one, and we email you when that countdown starts. After that, license checks for your keys fail, so move to another plan or to a self-hosted instance first.`,
          ],
        ]}
      />
    </Article>
  );
}
