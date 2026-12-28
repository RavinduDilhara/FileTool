import type { MetadataRoute } from "next";
import { site } from "@/config/site";
/**
 * Required by `output: "export"`: metadata routes are Route Handlers under the
 * hood, and Next refuses to pre-render one for a static export unless it is
 * explicitly declared static.
 */
export const dynamic = "force-static";


/**
 * Emitted as a static `robots.txt` at build time.
 *
 * `/search/` is disallowed because it holds the generated JSON indexes, which
 * are data for the search box rather than pages: crawling them wastes budget
 * and risks them being indexed as content.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/search/", "/vendor/"] }],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
