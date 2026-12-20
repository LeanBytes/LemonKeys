import Link from "next/link";
import { JsonLd, Logo } from "@/components/ui";
import { hosted } from "@/lib/auth";
import { MAINTENANCE, SITE_URL, SOURCE_URL, SUMMARY } from "@/lib/site";

const NAV = [
  ["/migrate-from-lemon-squeezy", "Migration guide"],
  ["/docs", "Docs"],
  ["/pricing", "Pricing"],
  ["/docs/self-hosting", "Self-hosting"],
];
const LEGAL = [
  ["/imprint", "Imprint"],
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/dpa", "Data processing agreement"],
];

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: "LemonKeys", url: SITE_URL, sameAs: [SOURCE_URL] },
            {
              "@type": "WebSite",
              "@id": `${SITE_URL}/#website`,
              name: "LemonKeys",
              url: SITE_URL,
              description: SUMMARY,
              inLanguage: "en",
              publisher: { "@id": `${SITE_URL}/#org` },
            },
          ],
        }}
      />
      <header className="sticky top-0 z-10 border-b border-zinc-100 bg-white/90 backdrop-blur">
        <nav className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3 text-sm">
          <Logo />
          {!MAINTENANCE && (
            <>
              <div className="hidden gap-6 md:flex">
                {NAV.map(([href, label]) => (
                  <Link key={href} href={href} className="text-zinc-600 hover:text-zinc-900">
                    {label}
                  </Link>
                ))}
              </div>
              <Link href="/login" className="ml-auto text-zinc-600 hover:text-zinc-900">
                Sign in
              </Link>
              <Link href="/login" className="btn-lemon">
                Get started
              </Link>
            </>
          )}
        </nav>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-zinc-100 bg-zinc-50">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 text-sm sm:grid-cols-3">
          <div>
            <Logo />
            <p className="muted mt-3">Lemon Squeezy-compatible license keys, after Lemon Squeezy.</p>
          </div>
          {!MAINTENANCE && (
            <>
              <ul className="space-y-2">
                <li>
                  <Link href="/lemon-squeezy-shutdown">Lemon Squeezy shutdown</Link>
                </li>
                <li>
                  <Link href="/migrate-from-lemon-squeezy">Migrate license keys</Link>
                </li>
                <li>
                  <Link href="/stripe-managed-payments-license-keys">Stripe Managed Payments license keys</Link>
                </li>
                <li>
                  <Link href="/license-key-management">License key management</Link>
                </li>
              </ul>
              <ul className="space-y-2">
                {NAV.slice(1).map(([href, label]) => (
                  <li key={href}>
                    <Link href={href}>{label}</Link>
                  </li>
                ))}
                <li>
                  <a href={SOURCE_URL}>Source code (AGPL-3.0)</a>
                </li>
              </ul>
            </>
          )}
        </div>
        <div className="mx-auto max-w-6xl space-y-3 px-6 pb-10 text-xs text-zinc-500">
          <p>
            LemonKeys is an independent open-source project, not affiliated with, endorsed or sponsored by Lemon Squeezy, Stripe,
            Paddle, Polar or Dodo Payments. Lemon Squeezy, Stripe, Paddle, Polar and Dodo Payments are trademarks of their respective
            owners. © 2026{" "}
            {hosted ? "LeanBytes UG (haftungsbeschränkt)" : "LemonKeys"}.
          </p>
          {hosted && (
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              {LEGAL.map(([href, label]) => (
                <Link key={href} href={href} className="hover:text-zinc-900">
                  {label}
                </Link>
              ))}
            </p>
          )}
        </div>
      </footer>
    </>
  );
}
