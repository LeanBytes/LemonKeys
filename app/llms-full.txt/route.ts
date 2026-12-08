// Every docs page as one Markdown file, for AI assistants (https://llmstxt.org).
import { docsLlms } from "@/lib/docs";

export const revalidate = false;

export async function GET() {
  return (await docsLlms.serve("/llms-full.txt"))!;
}
