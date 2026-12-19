import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // Docker image for self-hosting; Vercel ignores it
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Plain-Markdown copy of every docs page for AI assistants: /docs/<page>.md
  async rewrites() {
    return [{ source: "/docs/:path*.md", destination: "/llms.mdx/docs/:path*.md" }];
  },
  async redirects() {
    return [
      { source: "/self-hosting", destination: "/docs/self-hosting", permanent: true },
      { source: "/docs/stripe-key-issuing", destination: "/docs/payment-providers", permanent: true },
      { source: "/docs/stripe-key-issuing.md", destination: "/docs/payment-providers.md", permanent: true },
      // docs.lemonkeys.io is only an alias: one domain keeps all search authority
      {
        source: "/:path*",
        has: [{ type: "host", value: "docs.lemonkeys.io" }],
        destination: "https://lemonkeys.io/docs/:path*",
        permanent: true,
      },
    ];
  },
};

export default createMDX()(nextConfig);
