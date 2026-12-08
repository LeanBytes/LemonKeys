import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import { LogoMark } from "@/components/ui";
import { source } from "@/lib/docs";
import { SOURCE_URL } from "@/lib/site";

// Light only, like the rest of the site, so no theme class leaks onto the marketing pages.
export default function DocsRootLayout({ children }: LayoutProps<"/docs">) {
  return (
    <RootProvider theme={{ enabled: false }}>
      <DocsLayout
        tree={source.getPageTree()}
        nav={{ title: <LogoMark />, url: "/" }}
        githubUrl={SOURCE_URL}
        themeSwitch={{ enabled: false }}
        links={[
          { text: "Pricing", url: "/pricing" },
          { text: "Sign in", url: "/login" },
        ]}
      >
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
