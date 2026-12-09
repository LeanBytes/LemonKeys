import type { MetadataRoute } from "next";
import { MAINTENANCE, SITE_URL } from "@/lib/site";

// Search and AI crawlers (GPTBot, ClaudeBot, PerplexityBot, …) are all welcome on the public pages.
export default function robots(): MetadataRoute.Robots {
  if (MAINTENANCE) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/api/", "/v1/", "/claim/", "/login", "/reset-password"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
