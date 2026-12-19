import Link from "next/link";
import { pageMeta, SRC } from "@/lib/site";
import { Article, Faq, Sources } from "../content";

const TITLE = "Lemon Squeezy is shutting down: what happens to your license keys";
const LEAD =
  "Lemon Squeezy will stop processing payments, including subscription renewals, on March 31, 2027, and it won't extend the deadline. Its successor, Stripe Managed Payments, has no license keys, so every seller whose app validates Lemon Squeezy keys needs a new licensing backend before then.";

export const metadata = pageMeta("/lemon-squeezy-shutdown", TITLE, LEAD);

export default function Shutdown() {
  return (
    <Article path="/lemon-squeezy-shutdown" title={TITLE} lead={LEAD}>
      <h2>Key dates</h2>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Event</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>November 16, 2026</td>
            <td>
              Lemon Squeezy announces the shutdown and closes new store sign-ups (<a href={SRC.blog}>announcement</a>).
            </td>
          </tr>
          <tr>
            <td>December 2, 2026</td>
            <td>The migration tooling to Stripe Managed Payments launches in the Lemon Squeezy Migration Hub.</td>
          </tr>
          <tr>
            <td>Mid-January 2027</td>
            <td>Recommended latest date to start migrating. Lemon Squeezy says the process takes four to eight weeks.</td>
          </tr>
          <tr>
            <td>March 31, 2027</td>
            <td>Lemon Squeezy stops processing transactions, including renewals. Affiliate programs close the same day.</td>
          </tr>
          <tr>
            <td>December 1, 2027</td>
            <td>End of the promotional 1.5% Managed Payments fee that migrated stores may get.</td>
          </tr>
        </tbody>
      </table>
      <p>
        Lemon Squeezy is explicit that the date won&apos;t move: <a href={SRC.blog}>“We won’t be able to extend that deadline.”</a>
      </p>

      <h2>What moves to Stripe Managed Payments, and what doesn&apos;t</h2>
      <p>
        The official path is <a href={SRC.managedPayments}>Stripe Managed Payments</a>, Stripe&apos;s merchant-of-record service.
        The migration tooling recreates your products in Stripe (each variant becomes its own Stripe product), moves your customers
        and migrates eligible subscriptions, with at least 14 days&apos; notice to subscribers.
      </p>
      <p>Not included, according to Lemon Squeezy&apos;s own migration docs:</p>
      <ul>
        <li>
          License keys, files and download links:{" "}
          <a href={SRC.migration}>“Managed Payments doesn’t deliver files, license keys, or download links.”</a>
        </li>
        <li>Storefronts, email marketing and affiliates (Lemon Squeezy Affiliates closes on March 31, 2027)</li>
        <li>
          Checkout links, embeds, APIs and webhooks: <a href={SRC.migration}>“None of these redirect automatically.”</a>
        </li>
        <li>PayPal subscriptions, which can&apos;t be migrated</li>
      </ul>

      <h2>What this means for your license keys</h2>
      <p>
        Your app calls <code>api.lemonsqueezy.com/v1/licenses/…</code> to activate and validate keys. Lemon Squeezy hasn&apos;t
        published a separate end date for that License API, but it warns that without a new fulfillment solution{" "}
        <a href={SRC.fulfillment}>“customers may lose access to their license keys, files, and links after March 31, 2027”</a>,
        and nothing redirects automatically. Plan for the License API to stop answering.
      </p>
      <p>Three consequences follow:</p>
      <ol>
        <li>
          <strong>You need your keys and activations out of Lemon Squeezy.</strong> The documented{" "}
          <a href={SRC.exportOrders}>orders export</a> is a CSV without license keys or activations, so the data has to come
          through the API.
        </li>
        <li>
          <strong>You need to ship an app update before the deadline.</strong> Only a new build can call a different host, and
          users install updates slowly. The earlier it ships, the fewer installs are still pointed at Lemon Squeezy on March 31.
        </li>
        <li>
          <strong>You need a way to issue keys for new sales.</strong> Managed Payments takes the payment; something else
          has to create and deliver the key. Lemon Squeezy points sellers to{" "}
          <a href={SRC.comparison}>“a fulfillment or licensing app, or build your own integration.”</a>
        </li>
      </ol>

      <h2>Your options</h2>
      <h3>Build your own license server</h3>
      <p>
        Export keys and activations through the Lemon Squeezy API, host an activation API, handle your payment provider&apos;s webhooks idempotently,
        generate and email keys, and keep subscription and refund states in sync. Full control, and a few weeks of work plus
        on-call duty for the endpoint every one of your installs depends on.
      </p>
      <h3>Switch to another licensing service</h3>
      <p>
        Works if the service imports your keys and activations and you&apos;re willing to rewrite your client&apos;s licensing
        code. Check whether customers would have to re-activate: anything that drops instance IDs invalidates the activations stored
        on their devices.
      </p>
      <h3>Use a Lemon Squeezy-compatible License API</h3>
      <p>
        <Link href="/">LemonKeys</Link> imports keys and activations with their original IDs, answers the same{" "}
        <code>/v1/licenses/*</code> endpoints with the same JSON, and issues new keys from Stripe, Paddle, Polar and Dodo Payments
        checkouts. The change in your app is the hostname. It&apos;s open source, so you can also run it yourself.{" "}
        <Link href="/migrate-from-lemon-squeezy">See the migration guide</Link>.
      </p>

      <h2>Checklist before March 31, 2027</h2>
      <ul>
        <li>Start the move to Stripe Managed Payments, or another payment provider, by mid-January 2027</li>
        <li>Move license keys and activations to their new home</li>
        <li>Ship app updates that validate against the new License API host</li>
        <li>Set up key issuing for purchases made through your new payment provider</li>
        <li>Export the orders, customers and subscriptions you need for your records</li>
        <li>Replace checkout links, embeds and webhooks that point at Lemon Squeezy</li>
      </ul>

      <Faq
        items={[
          [
            "When does Lemon Squeezy shut down?",
            "Lemon Squeezy stops processing payments, including subscription renewals, on March 31, 2027. New store sign-ups closed on November 16, 2026, and Lemon Squeezy has said it won't extend the deadline.",
          ],
          [
            "Will Lemon Squeezy license keys keep working after March 31, 2027?",
            "Lemon Squeezy hasn't promised that. Its docs say customers may lose access to their license keys after March 31, 2027 unless sellers move fulfillment elsewhere, and API calls don't redirect anywhere automatically.",
          ],
          [
            "Does Stripe Managed Payments include license keys?",
            "No. Lemon Squeezy's migration docs say Managed Payments doesn't deliver files, license keys, or download links, and recommend a licensing app or your own integration.",
          ],
          [
            "Who can migrate to Stripe Managed Payments?",
            "Businesses incorporated in a country Managed Payments supports and selling eligible digital products such as software and SaaS. Each store is reviewed separately; Stripe's eligibility page lists the supported countries.",
          ],
          [
            "How long does the migration take?",
            "Lemon Squeezy estimates four to eight weeks for the move to Stripe Managed Payments and recommends starting by mid-January 2027. Moving license keys to LemonKeys takes minutes, plus the time your app update needs to reach users.",
          ],
        ]}
      />
      <Sources
        links={[
          ["Lemon Squeezy: Saying goodbye to Lemon Squeezy (Nov 16, 2026)", SRC.blog],
          ["Lemon Squeezy docs: Migration", SRC.migration],
          ["Lemon Squeezy docs: Digital fulfillment", SRC.fulfillment],
          ["Lemon Squeezy docs: Comparison with Managed Payments", SRC.comparison],
          ["Lemon Squeezy docs: Migration FAQ", SRC.faq],
          ["Lemon Squeezy docs: Affiliates", SRC.affiliates],
          ["Lemon Squeezy docs: Exporting orders", SRC.exportOrders],
          ["Stripe docs: Managed Payments", SRC.managedPayments],
        ]}
      />
    </Article>
  );
}
