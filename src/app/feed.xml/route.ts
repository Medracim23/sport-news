import { getAllArticles } from "@/lib/content";
import { getCategory } from "@/lib/categories";
import { getSiteUrl } from "@/lib/site-url";
import { siteConfig } from "@/config/site";

export const dynamic = "force-static";

function cdata(input: string): string {
  return `<![CDATA[${input.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
}

export async function GET() {
  const base = await getSiteUrl();
  const articles = getAllArticles().slice(0, 30);

  const itemsXml = articles
    .map((a) => {
      const url = `${base}/news/${a.slug}/`;
      return `    <item>
      <title>${cdata(a.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(a.date).toUTCString()}</pubDate>
      <category>${cdata(getCategory(a.category).name)}</category>
      <description>${cdata(a.excerpt)}</description>
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${cdata(siteConfig.name + " — أخبار الكرة الجزائرية والأفريقية")}</title>
    <link>${base}/</link>
    <atom:link href="${base}/feed.xml" rel="self" type="application/rss+xml" />
    <description>${cdata(siteConfig.description)}</description>
    <language>ar-DZ</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${itemsXml}
  </channel>
</rss>`;

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=600, stale-while-revalidate=600",
    },
  });
}
