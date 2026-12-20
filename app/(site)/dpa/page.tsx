import { notFound } from "next/navigation";
import { hosted } from "@/lib/auth";
import Link from "next/link";
import { pageMeta } from "@/lib/site";
import { Legal } from "../content";

export const metadata = pageMeta(
  "/dpa",
  "Data processing agreement",
  "How LemonKeys processes your buyers' personal data on your behalf, under Art. 28 GDPR.",
);

export default function Dpa() {
  if (!hosted) notFound(); // LeanBytes' texts belong to lemonkeys.io, not to self-hosted instances
  return (
    <Legal title="Data processing agreement" effective="December 20, 2026">
      <p>
        This agreement is between you, the seller using the hosted LemonKeys service (the controller), and LeanBytes UG
        (haftungsbeschränkt), Sindelfingen, Germany (we, the processor). It forms part of the <Link href="/terms">terms of service</Link>{" "}
        and meets Art. 28 of the General Data Protection Regulation (GDPR). It applies to the personal data we process for you in
        LemonKeys.
      </p>

      <h2>1. What we do, and for how long</h2>
      <p>
        We store your license keys and the buyer data that comes with them, import and sync them from Lemon Squeezy, issue keys for
        your Stripe, Paddle, Polar and Dodo Payments sales, answer your apps&apos; license checks, and email keys to your buyers. We do this for as long as your account
        exists, and then delete the data as section 9 says.
      </p>

      <h2>2. Whose data, and which</h2>
      <ul>
        <li>
          <strong>People concerned:</strong> your buyers, and the people using the devices your apps activate.
        </li>
        <li>
          <strong>Data:</strong> name, email address, order and customer numbers, products bought, license keys, activations with
          device name and date, and the content of key emails. For keys sold through Lemon Squeezy, also the order as Lemon Squeezy
          sent it: order number, purchase date, price, currency, tax, refund status, the store's name and details, the buyer name and
          email, a signed link to the buyer's receipt, and any affiliate's identifiers and commission.
        </li>
      </ul>
      <p>We do not process special categories of personal data.</p>

      <h2>3. Your instructions</h2>
      <p>
        We process the data only on your documented instructions. These Terms, this agreement and the settings you make in the
        dashboard are those instructions. If the law requires other processing, we tell you first unless the law forbids it. If we
        think an instruction breaks data protection law, we tell you.
      </p>

      <h2>4. Confidentiality</h2>
      <p>Everyone who can access the data is bound to confidentiality.</p>

      <h2>5. Security</h2>
      <p>
        We take the technical and organisational measures in annex 1. We may improve them, but the level of protection does not
        fall.
      </p>

      <h2>6. Subprocessors</h2>
      <p>
        You authorise the subprocessors in annex 2. We tell you by email at least 30 days before we add or replace one. You may object
        for a good reason; if we cannot address it, you may end the agreement before the change. Each subprocessor is bound to the
        same data protection obligations as we are, and we remain responsible to you for its work.
      </p>

      <h2>7. Helping you</h2>
      <p>
        We help you answer requests from the people concerned, such as for access or deletion, and help you with security, breach
        notifications, impact assessments and consulting the authorities, as far as the information available to us allows.
      </p>

      <h2>8. Breaches</h2>
      <p>
        If we become aware of a breach affecting your data, we tell you without undue delay, with the information you need to meet
        your own obligations, as far as we have it.
      </p>

      <h2>9. Deletion</h2>
      <p>
        When your account is closed, we delete the data within 30 days, unless the law requires us to keep it. Before that, you can ask
        for a copy.
      </p>

      <h2>10. Audits</h2>
      <p>
        We give you the information you need to show that we meet these obligations. You, or an auditor you appoint who is bound to
        confidentiality, may inspect our compliance with reasonable notice and without disrupting the service, at your expense.
      </p>

      <h2>11. Transfers outside the European Union</h2>
      <p>Data leaves the European Union only under the safeguards of Chapter V GDPR.</p>

      <h2>12. Liability and precedence</h2>
      <p>
        Liability follows Art. 82 GDPR and otherwise the Terms. Where this agreement and the Terms differ on data protection, this
        agreement prevails.
      </p>

      <h2>Annex 1: Technical and organisational measures</h2>
      <ul>
        <li>The database and the application run in Frankfurt, Germany.</li>
        <li>Every connection is encrypted with TLS, including the one between the application and the database.</li>
        <li>
          The database is encrypted at rest. Lemon Squeezy and payment-provider API keys are encrypted again (AES-256-GCM) with a key kept
          outside the database.
        </li>
        <li>
          Every record carries its seller&apos;s account, and every dashboard query is limited to the signed-in seller. The database
          is not open to the public: its Data API is off and row level security is on for every table.
        </li>
        <li>Only LeanBytes staff who need it can access production systems, through personal accounts with two-factor authentication.</li>
        <li>The database is backed up daily.</li>
        <li>
          LemonKeys does not store the IP addresses of license checks. Lemon Squeezy API keys are deleted after April 30, 2027.
        </li>
      </ul>

      <h2>Annex 2: Subprocessors</h2>
      <ul>
        <li>
          <strong>Vercel Inc., USA:</strong> runs the application, in Frankfurt, Germany.
        </li>
        <li>
          <strong>Supabase Inc., USA:</strong> database and sign-in, in Frankfurt, Germany.
        </li>
        <li>
          <strong>Resend, USA:</strong> sends key emails.
        </li>
      </ul>
    </Legal>
  );
}
