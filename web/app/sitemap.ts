import type { MetadataRoute } from "next";

const SITE = "https://spacesmem.com";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/docs", "/security", "/labs", "/terms", "/privacy"].map((path) => ({ url: `${SITE}${path}` }));
}
