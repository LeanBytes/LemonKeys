import type { MetadataRoute } from "next";
import { source } from "@/lib/docs";
import { PAGES, SITE_URL, UPDATED } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...PAGES.map((p) => ({
      url: SITE_URL + p.path,
      lastModified: UPDATED,
      priority: p.path === "/" ? 1 : 0.8,
    })),
    ...source.getPages().map((p) => ({ url: SITE_URL + p.url, lastModified: UPDATED, priority: 0.7 })),
  ];
}
