import { notFound } from "next/navigation";
import { hosted } from "@/lib/auth";
import Link from "next/link";
import { GRACE_DAYS, PLANS, TRIAL_DAYS } from "@/lib/billing";
import { pageMeta, SOURCE_URL } from "@/lib/site";
import { Legal } from "../content";

export const metadata = pageMeta("/terms", "Terms of service", "The terms for using the hosted LemonKeys service at lemonkeys.io.");

export default function Terms() {
  if (!hosted) notFound(); // LeanBytes' texts belong to lemonkeys.io, not to self-hosted instances
  return (
    <Legal title="Terms of service" effective="December 13, 2026">
      <h2>1. Who we are</h2>
      <p>
        LeanBytes UG (haftungsbeschränkt), Sindelfingen, Germany. Represented by Stephan Arenswald. Registered at the Amtsgericht
        Stuttgart under HRB 804213. Contact: <a href="mailto:legal@leanbytes.io">legal@leanbytes.io</a>. Our postal address is in the{" "}
        <Link href="/imprint">imprint</Link>.
      </p>
      <p>These Terms cover the hosted LemonKeys service at lemonkeys.io. They apply when you create an account.</p>

      <h2>2. For businesses only</h2>
      <p>
        LemonKeys is for people and companies who sell software. By creating an account you confirm that you use it for your trade,
        business or profession. Rights the law gives only to consumers, including any right of withdrawal, do not apply.
      </p>

      <h2>3. What LemonKeys does</h2>
      <p>
        LemonKeys stores your license keys and answers your apps&apos; license checks in the format of the Lemon Squeezy License API.
        It imports keys from Lemon Squeezy and keeps them in sync, and it issues keys for sales made through your Stripe, Paddle, Polar or Dodo Payments account.
      </p>
      <p>
        <strong>Open source.</strong> The source code of LemonKeys is published under the{" "}
        <a href={SOURCE_URL}>GNU Affero General Public License v3.0</a>. You may run your own copy instead of using ours; that licence
        governs the code, and these Terms govern our hosted service.
      </p>

      <h2>4. Your account</h2>
      <p>
        Keep your sign-in safe. You are responsible for what happens in your account. Tell us straight away if you think someone else
        is using it.
      </p>

      <h2>5. Plans and payment</h2>
      <p>
        The plans and their limits are on the <Link href="/pricing">pricing page</Link>. Plans are monthly and renew automatically
        until you cancel. Prices exclude VAT; the total is shown before you confirm.
      </p>
      <p>
        Plans are sold through Stripe Managed Payments. Stripe is the merchant of record: it takes your payment, handles tax and
        issues your invoice. We never receive your card or bank details.
      </p>
      <p>
        You can change or cancel your plan at any time from the dashboard. A cancellation takes effect at the end of the month you
        have paid for. Paid months are not refunded, unless we failed to provide the service or the law requires a refund.
      </p>

      <h2>6. Trial, limits and the grace period</h2>
      <p>
        New accounts can use LemonKeys free for {TRIAL_DAYS} days. After that, importing keys and creating keys or products need an
        active plan. Keys that arrive through Lemon Squeezy webhooks and your payment provider&apos;s checkouts are always stored, so no buyer loses a key.
      </p>
      <p>
        Plans are priced by valid keys: keys that can still be activated or validated, not counting test-mode keys. If your valid keys exceed your plan, we move
        you to the smallest plan that holds them and tell you by email; its price applies from your next renewal. Above{" "}
        {PLANS.scale.keys.toLocaleString("en")} valid keys we agree on a price with you, and your keys keep validating meanwhile.
      </p>
      <p>
        If your plan ends or is not paid, or your trial ends without a plan, your keys keep validating for {GRACE_DAYS} days. After
        that, license checks for your keys fail until you choose a plan.
      </p>

      <h2>7. Your data</h2>
      <p>
        Your keys, products and settings remain yours, and so does your customers&apos; data in them. We use them only to provide
        LemonKeys. For your customers&apos; personal data we act as your processor under our{" "}
        <Link href="/dpa">data processing agreement</Link>, which forms part of these Terms.
      </p>
      <p>
        You are responsible for being allowed to bring the data to LemonKeys, and for telling your customers about it in your own
        privacy policy.
      </p>
      <p>
        <strong>Connected accounts.</strong> We store the Lemon Squeezy and payment-provider API keys you give us encrypted, and use them only to
        import and sync keys, list your products, read checkouts and register and remove webhooks. You can disconnect them at any time. We delete the Lemon Squeezy
        API key after April 30, 2027.
      </p>
      <p>
        <strong>Leaving.</strong> Ask us and we send you a copy of your keys and activations. When your account is closed, we delete
        your data within 30 days, except records the law requires us to keep.
      </p>

      <h2>8. Availability</h2>
      <p>
        LemonKeys is provided as available. We work to keep it running and to fix problems quickly, but we do not promise
        uninterrupted access unless we have agreed a service level with you in writing. Build your apps so that a failed license check
        does not lock out a paying customer at once, for example by trusting the last successful check for a while.
      </p>
      <p>
        We are not responsible for Lemon Squeezy or Stripe, or for changes they make. If we ever stop running LemonKeys, we will tell
        you at least three months beforehand, so that you can move your keys to your own instance.
      </p>

      <h2>9. Fair use</h2>
      <p>
        Do not use LemonKeys unlawfully, to send unsolicited email, or in a way that degrades it for others, such as excessive
        automated requests. We may suspend an account that does, and we will tell you why.
      </p>

      <h2>10. Changes</h2>
      <p>
        <strong>To the service.</strong> We may change LemonKeys where there is a good reason, such as a change in law, a security
        fix or a change by Lemon Squeezy or Stripe. We will not materially reduce what your paid plan includes, or raise its price,
        without telling you by email at least 30 days beforehand. You can then cancel before the change takes effect.
      </p>
      <p>
        <strong>To these Terms.</strong> A new version applies to accounts created on or after its effective date. If you already have
        an account, the Terms you agreed to keep applying to it. We will not change them for you unless you agree to the change, or
        unless the law requires it, and then only from the date the law requires.
      </p>

      <h2>11. Liability</h2>
      <p>
        We are liable without limitation for intent, gross negligence, and negligently caused injury to life, body or health.
        Liability under mandatory product liability law, for fraudulently concealed defects, and under any guarantee we expressly
        give, is unaffected.
      </p>
      <p>
        In other cases of ordinary negligence we are liable only for breach of an essential contractual obligation, one whose
        fulfilment makes proper performance of the contract possible and on which you can ordinarily rely. In those cases liability is
        limited to the foreseeable damage typical of the contract at the time it was concluded, and does not extend to lost profit,
        lost revenue or other indirect loss.
      </p>
      <p>
        Otherwise liability for ordinary negligence is excluded. These limitations apply equally to our legal representatives and to
        anyone we engage to perform our obligations.
      </p>

      <h2>12. Ending the agreement</h2>
      <p>
        You may close your account at any time by writing to us. For plans, see section 5. We may suspend or end your account if you
        seriously breach these Terms. Where the breach is one you can put right, we will tell you and give you reasonable time to do
        so first, unless it needs acting on immediately.
      </p>

      <h2>13. Law and disputes</h2>
      <p>German law applies. The courts of Stuttgart have exclusive jurisdiction.</p>

      <h2>14. General</h2>
      <p>
        Anything we have specifically agreed with you takes precedence over these Terms. Otherwise these Terms, together with the
        data processing agreement, are the whole agreement between us. If a provision turns out to be invalid, the rest stands and the
        statutory rule takes its place. Not enforcing a provision is not a waiver of it. These Terms are written in English and the
        English version governs.
      </p>

      <h2>15. Contact</h2>
      <p>
        LeanBytes UG (haftungsbeschränkt), <a href="mailto:legal@leanbytes.io">legal@leanbytes.io</a>, postal address in the{" "}
        <Link href="/imprint">imprint</Link>.
      </p>
    </Legal>
  );
}
