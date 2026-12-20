import { notFound } from "next/navigation";
import { hosted } from "@/lib/auth";
import Link from "next/link";
import { pageMeta } from "@/lib/site";
import { Legal } from "../content";

export const metadata = pageMeta(
  "/privacy",
  "Privacy policy",
  "What LemonKeys stores about visitors, sellers and their buyers, who helps us, and your rights.",
);

export default function Privacy() {
  if (!hosted) notFound(); // LeanBytes' texts belong to lemonkeys.io, not to self-hosted instances
  return (
    <Legal title="Privacy policy" effective="December 20, 2026">
      <h2>1. Who we are</h2>
      <p>
        LeanBytes UG (haftungsbeschränkt), Sindelfingen, Germany, runs LemonKeys at lemonkeys.io. Represented by Stephan Arenswald.{" "}
        <a href="mailto:privacy@leanbytes.io">privacy@leanbytes.io</a>. Our postal address is in the <Link href="/imprint">imprint</Link>.
      </p>

      <h2>2. In short</h2>
      <p>
        LemonKeys stores license keys for software sellers so that their apps can check them. We keep what that needs and nothing
        more. The website has no analytics, no ads and no tracking cookies, and we do not sell anything to anyone.
      </p>
      <p>
        This policy covers the website, seller accounts and the keys sellers keep with us. If you bought an app whose seller uses
        LemonKeys, section 5 is for you. If you run LemonKeys on your own server, we receive nothing from it and this policy does not
        apply to it.
      </p>

      <h2>3. Visiting the website</h2>
      <p>
        Our hosting provider processes the technical data every request carries, such as IP address, time, the address requested and
        browser, to deliver the pages and to protect them against attacks. We rely on our legitimate interest in running a secure
        website. We do not use this data to find out who you are. The only cookies are the ones that signing in needs.
      </p>

      <h2>4. Your seller account</h2>
      <p>
        <strong>What we store.</strong> Your email address. If you sign in with GitHub, the profile details GitHub passes on, such as
        your user name. The store details you enter: sender name, reply-to address and key email text. Your plan and its status. The
        Lemon Squeezy and payment-provider API keys you connect, encrypted.
      </p>
      <p>
        <strong>Signing in.</strong> Sign-ins are recorded with IP address and browser to keep accounts secure. Cookies keep you
        signed in; they are needed for the dashboard to work and are removed when you sign out.
      </p>
      <p>
        <strong>Why.</strong> To provide the service you signed up for, and for the sign-in records, our legitimate interest in
        keeping accounts secure.
      </p>
      <p>
        <strong>Paying for a plan.</strong> Plans are sold through Stripe Managed Payments. Stripe is the merchant of record and
        handles your payment and billing data under its own privacy policy. We receive your plan, its status and a customer reference,
        never your card or bank details.
      </p>
      <p>
        <strong>Email.</strong> We email you about your account, for example to confirm your address, reset your password, or
        before license checks for your keys would stop, and send test emails when you ask for them.
      </p>
      <p>
        <strong>How long.</strong> While your account exists. When it is closed, we delete your account and your keys within 30
        days, except records the law requires us to keep. The Lemon Squeezy API key is deleted after April 30, 2027.
      </p>

      <h2>5. Keys and buyer data we hold for sellers</h2>
      <p>
        Sellers keep their license keys with us together with the buyer details that come with them: name, email address, order and
        customer numbers, the product bought, and the activations an app reports, with the device name and date. For keys sold
        through Lemon Squeezy we also keep the order the key came from, as Lemon Squeezy sent it: order number, purchase date,
        price, currency, tax, refund status, the store's name and details, the buyer name and email, a signed link to the buyer's
        receipt, and any affiliate's identifiers and commission. The product and variant bought go with it. It is as of the last
        import, sync or webhook, so a refund made later shows only after the next one. Sellers bring
        this in from Lemon Squeezy, Stripe, Paddle, Polar or Dodo Payments, or enter it themselves. When a seller sells through Stripe,
        Paddle, Polar or Dodo Payments, we read the checkout to issue the key and email it to the buyer.
      </p>
      <p>
        For this data we act for the seller, under our <Link href="/dpa">data processing agreement</Link> and only on the
        seller&apos;s instructions. The seller is responsible for it. If you bought an app and have a question about your data, ask
        its seller. If you write to us instead, we pass your request on.
      </p>
      <p>License checks pass through our hosting provider like any request (section 3). LemonKeys itself does not store their IP addresses.</p>

      <h2>6. The companies we rely on</h2>
      <p>Each of these acts for us, and only for the purpose named.</p>
      <ul>
        <li>
          <strong>Hosting:</strong> Vercel Inc., USA. Our application runs in Frankfurt, Germany; pages may be delivered from a
          location near you.
        </li>
        <li>
          <strong>Database and sign-in:</strong> Supabase Inc., USA, on servers in Frankfurt, Germany.
        </li>
        <li>
          <strong>Sending email:</strong> Resend, USA.
        </li>
      </ul>
      <p>
        Two others act under their own privacy policies: Stripe, which sells our plans as merchant of record, and GitHub, if you
        choose to sign in with it. Where a company is outside the European Union, the transfer is covered by the safeguards the law
        requires.
      </p>
      <p>
        The Lemon Squeezy and payment-provider accounts you connect are yours. We use the API keys you give us only to read your license
        keys, orders, products, stores and checkouts, and to register and remove the webhooks LemonKeys needs.
      </p>

      <h2>7. Your rights</h2>
      <p>
        You can ask what we hold about you, have it corrected or deleted, restrict or object to how we use it, receive a copy, and
        withdraw any consent you have given. Write to <a href="mailto:privacy@leanbytes.io">privacy@leanbytes.io</a>.
      </p>

      <h2>8. Complaints</h2>
      <p>
        You can complain to a data protection authority at any time. The one responsible for us is the Landesbeauftragter für
        Datenschutz und Informationsfreiheit Baden-Württemberg, Lautenschlagerstraße 20, 70173 Stuttgart,{" "}
        <a href="mailto:poststelle@lfdi.bwl.de">poststelle@lfdi.bwl.de</a>.
      </p>

      <h2>9. Changes, and how to reach us</h2>
      <p>
        We update this policy when what we do changes. The date at the top says when this version took effect. LeanBytes UG
        (haftungsbeschränkt), <a href="mailto:privacy@leanbytes.io">privacy@leanbytes.io</a>, postal address in the{" "}
        <Link href="/imprint">imprint</Link>.
      </p>
    </Legal>
  );
}
