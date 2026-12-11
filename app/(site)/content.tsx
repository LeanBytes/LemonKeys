// Building blocks for long-form pages: dated article shell, FAQ with schema, sources, call to action.
import Link from "next/link";
import { JsonLd } from "@/components/ui";
import { shareImage, SITE_URL, UPDATED, UPDATED_LABEL } from "@/lib/site";

type ArticleProps = { path: string; title: string; lead: string; type?: string; children: React.ReactNode };

export function Article({ path, title, lead, type = "Article", children }: ArticleProps) {
  const org = { "@type": "Organization", name: "LemonKeys", url: SITE_URL };
  return (
    <article className="mx-auto max-w-3xl px-6 py-16">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": type,
              headline: title,
              description: lead,
              image: SITE_URL + shareImage("home").url,
              inLanguage: "en",
              datePublished: UPDATED,
              dateModified: UPDATED,
              author: org,
              publisher: org,
              mainEntityOfPage: SITE_URL + path,
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "LemonKeys", item: SITE_URL },
                { "@type": "ListItem", position: 2, name: title, item: SITE_URL + path },
              ],
            },
          ],
        }}
      />
      <p className="muted">
        Last updated <time dateTime={UPDATED}>{UPDATED_LABEL}</time>
      </p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight text-balance">{title}</h1>
      <p className="mt-6 text-lg leading-8 text-zinc-700">{lead}</p>
      <div className="copy mt-8">{children}</div>
      <Cta />
    </article>
  );
}

// Answers are plain strings so the same text feeds the page and the FAQPage schema.
export function Faq({ items }: { items: [string, string][] }) {
  return (
    <section>
      <h2>Frequently asked questions</h2>
      {items.map(([question, answer]) => (
        <div key={question}>
          <h3>{question}</h3>
          <p>{answer}</p>
        </div>
      ))}
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: items.map(([question, answer]) => ({
            "@type": "Question",
            name: question,
            acceptedAnswer: { "@type": "Answer", text: answer },
          })),
        }}
      />
    </section>
  );
}

export function Sources({ links }: { links: [string, string][] }) {
  return (
    <section>
      <h2>Sources</h2>
      <ul>
        {links.map(([label, href]) => (
          <li key={href}>
            <a href={href}>{label}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Cta() {
  return (
    <aside className="mt-16 rounded-2xl bg-lemon-50 p-8 ring-1 ring-lemon-200">
      <p className="text-xl font-bold">Move your license keys before March 31, 2027</p>
      <p className="mt-2 text-zinc-700">
        One API key to import everything, one hostname to change in your app. Your customers keep their activations.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/login" className="btn-lemon">
          Import your keys
        </Link>
        <Link href="/migrate-from-lemon-squeezy" className="btn-light">
          Read the migration guide
        </Link>
      </div>
    </aside>
  );
}

// Imprint, privacy policy, terms and DPA: plain text, no call to action.
export function Legal({ title, effective, children }: { title: string; effective?: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-bold tracking-tight">{title}</h1>
      {effective && <p className="muted mt-2">Effective date: {effective}</p>}
      <div className="copy mt-8">{children}</div>
    </article>
  );
}
