// Developer docs: MDX files in content/docs, served at /docs by Fumadocs.
import { llms, loader } from "fumadocs-core/source";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import { SITE_URL } from "./site";

const docs = defineDocs({
  dir: "content/docs",
  docs: { schema: pageSchema, postprocess: { includeProcessedMarkdown: true } },
  meta: { schema: metaSchema },
});

export const source = loader({ baseUrl: "/docs", source: docs.toFumadocsSource() });

// Markdown versions of the docs for AI assistants (/llms-full.txt and /docs/<page>.md).
export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${SITE_URL}${page.url})\n\n${await page.data.getText("processed")}`,
});
