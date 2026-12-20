import Link from "next/link";
import { pageMeta, SRC } from "@/lib/site";
import { Article, Faq, Sources } from "../content";

const TITLE = "License keys for Stripe Managed Payments";
const LEAD =
  "Stripe Managed Payments doesn't include license keys: Lemon Squeezy's migration docs say it “doesn't deliver files, license keys, or download links.” To sell licensed software through it, you issue keys from Stripe webhooks yourself or connect a licensing service. LemonKeys issues them from your checkouts with the product and variant IDs your Lemon Squeezy keys had.";

export const metadata = pageMeta("/stripe-managed-payments-license-keys", TITLE, LEAD);

export default function StripeKeys() {
  return (
    <Article path="/stripe-managed-payments-license-keys" title={TITLE} lead={LEAD}>
      <h2>What Managed Payments does and doesn&apos;t do</h2>
      <p>
        <a href={SRC.managedPayments}>Stripe Managed Payments</a> makes Stripe the merchant of record: it calculates and remits
        sales tax and VAT, sends receipts and invoices, and handles disputes, all through Stripe Checkout or Payment Links. Fulfillment
        is up to you. Stripe&apos;s setup guide asks you to run post-checkout actions from webhooks rather than only from your success
        page, and Lemon Squeezy&apos;s comparison lists license keys as{" "}
        <a href={SRC.comparison}>“Not included. Connect a fulfillment or licensing app, or build your own integration.”</a>
      </p>

      <h2>How LemonKeys issues keys for Stripe Managed Payments</h2>
      <ol>
        <li>
          <strong>Connect Stripe.</strong> Create a restricted key with Checkout Sessions: Read and Webhook Endpoints: Write. LemonKeys
          creates the webhook endpoint in your account.
        </li>
        <li>
          <strong>Link products.</strong> Attach a Stripe price or product ID to each product in LemonKeys. Imported Lemon Squeezy
          variants keep their store, product and variant IDs.
        </li>
        <li>
          <strong>A buyer pays.</strong> On <code>checkout.session.completed</code>, or{" "}
          <code>checkout.session.async_payment_succeeded</code> for delayed methods, LemonKeys issues one key per linked line item.
        </li>
        <li>
          <strong>The buyer gets the key</strong> in an email you write (subject and text with placeholders such as the product
          name), sent under your store name with your support address as reply-to, and optionally on a success page right after
          checkout.
        </li>
        <li>
          <strong>Your app validates it</strong> through the same <Link href="/docs/license-api">License API</Link> it already uses for Lemon
          Squeezy keys.
        </li>
      </ol>
      <p>
        Paddle, Polar and Dodo Payments checkouts work the same way: <Link href="/docs/payment-providers">setup per provider</Link>.
      </p>

      <h2>Subscriptions and refunds</h2>
      <table>
        <thead>
          <tr>
            <th>Stripe event</th>
            <th>Effect on the key</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Subscription ends</td>
            <td>Status becomes expired, as with Lemon Squeezy subscription keys</td>
          </tr>
          <tr>
            <td>Full refund of a one-time purchase</td>
            <td>Key is disabled</td>
          </tr>
          <tr>
            <td>Quantity above 1</td>
            <td>One key with the activation limit multiplied by the quantity</td>
          </tr>
          <tr>
            <td>Webhook retried or duplicated</td>
            <td>No duplicate key; each checkout line item is issued once</td>
          </tr>
        </tbody>
      </table>

      <h2>Why the IDs matter</h2>
      <p>
        Lemon Squeezy recommends checking <code>meta.store_id</code>, <code>meta.product_id</code> or{" "}
        <code>meta.variant_id</code> after validating a key, and many apps hard-code those values to tell editions apart. Keys issued
        for a linked Lemon Squeezy variant carry the same IDs, so the builds you already shipped accept keys sold through Stripe.
      </p>

      <Faq
        items={[
          [
            "Can Stripe Managed Payments generate license keys?",
            "No. Managed Payments handles payment, tax and receipts but not fulfillment. Lemon Squeezy's migration docs list license keys as not included and suggest a licensing app or your own integration.",
          ],
          [
            "Which Stripe permissions does LemonKeys need?",
            "A restricted key with Checkout Sessions: Read, to see what was bought and by whom, and Webhook Endpoints: Write, to create the webhook that notifies LemonKeys of purchases, subscription ends and refunds.",
          ],
          [
            "Do I need to change my Stripe Checkout integration?",
            "No. LemonKeys reacts to the checkouts you already create, including Payment Links. Setting the success URL to the LemonKeys claim page is optional.",
          ],
          [
            "Does this work without Lemon Squeezy?",
            "Yes. Add products in LemonKeys, link them to Stripe prices and use the License API from your app; no Lemon Squeezy history is required.",
          ],
        ]}
      />
      <Sources
        links={[
          ["Stripe docs: Managed Payments", SRC.managedPayments],
          ["Stripe docs: Set up Managed Payments", SRC.managedPaymentsSetup],
          ["Lemon Squeezy docs: Migration", SRC.migration],
          ["Lemon Squeezy docs: Comparison with Managed Payments", SRC.comparison],
        ]}
      />
    </Article>
  );
}
