import type { MetadataRoute } from "next";

const SITE = "https://spacesmem.com";

/** Public pages are crawlable; signed-in, admin, API and sign-in/activation flows are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/space", "/admin", "/api", "/auth", "/activate", "/join", "/start"] },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
