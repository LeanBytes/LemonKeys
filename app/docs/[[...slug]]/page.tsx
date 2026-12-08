import { DocsBody, DocsDescription, DocsPage, DocsTitle, MarkdownCopyButton, ViewOptionsPopover } from "fumadocs-ui/layouts/docs/page";
import { createRelativeLink } from "fumadocs-ui/mdx";
import { notFound } from "next/navigation";
import { getMDXComponents } from "@/components/mdx";
import { JsonLd } from "@/components/ui";
import { source } from "@/lib/docs";
import { pageMeta, SITE_URL, SOURCE_URL, UPDATED, UPDATED_LABEL } from "@/lib/site";

export default async function DocPage({ params }: PageProps<"/docs/[[...slug]]">) {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const MDX = page.data.body;
  const markdownUrl = `${page.url}.md`;
  const org = { "@type": "Organization", name: "LemonKeys", url: SITE_URL };
  const crumbs = [
    { name: "Docs", url: "/docs" },
    ...(page.url === "/docs" ? [] : [{ name: page.data.title, url: page.url }]),
  ];

  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "TechArticle",
              headline: page.data.title,
              description: page.data.description,
              url: SITE_URL + page.url,
              inLanguage: "en",
              dateModified: UPDATED,
              author: org,
              publisher: org,
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: SITE_URL + c.url })),
            },
          ],
        }}
      />
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription className="mb-0">{page.data.description}</DocsDescription>
      <div className="flex flex-row flex-wrap items-center gap-2 border-b pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={`${SOURCE_URL}/blob/main/content/docs/${encodeURI(page.path)}`} />
        <span className="ml-auto text-xs text-fd-muted-foreground">
          Updated <time dateTime={UPDATED}>{UPDATED_LABEL}</time>
        </span>
      </div>
      <DocsBody>
        <MDX components={getMDXComponents({ a: createRelativeLink(source, page) })} />
      </DocsBody>
    </DocsPage>
  );
}

export async function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata({ params }: PageProps<"/docs/[[...slug]]">) {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const meta = pageMeta(page.url, page.data.title, page.data.description ?? "");
  // Search results cut titles at about 60 characters: long ones go without the " | LemonKeys" suffix.
  return page.data.title.length > 48 ? { ...meta, title: { absolute: page.data.title } } : meta;
}
