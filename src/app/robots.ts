import type { MetadataRoute } from "next";
import { getSiteBaseUrl } from "@/lib/site-url";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const base = getSiteBaseUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/setup", "/setup/"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
