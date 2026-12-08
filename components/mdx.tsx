// Components available inside content/docs/*.mdx.
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import { Faq } from "@/app/(site)/content";
import { AgentPrompt, HerokuButton, JsonLd } from "@/components/ui";

export function getMDXComponents(components?: MDXComponents) {
  return { ...defaultMdxComponents, AgentPrompt, Faq, HerokuButton, JsonLd, ...components } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
