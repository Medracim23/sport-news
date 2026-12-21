import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { getCategory } from "./categories";

export interface SourceItem {
  name: string;
  url: string;
}

export interface ArticleSummary {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  date: string;
  updatedAt?: string;
  author: string;
  image: string;
  imageAlt: string;
  featured: boolean;
  tags: string[];
  readingMinutes: number;
}

export interface Article extends ArticleSummary {
  sources: SourceItem[];
  html: string;
  searchText: string;
}

const CONTENT_DIR = path.join(process.cwd(), "content", "articles");

function normalizeTags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((t) => String(t)).filter(Boolean);
  if (typeof raw === "string" && raw.trim()) {
    return raw.split(",").map((t) => t.trim()).filter(Boolean);
  }
  return [];
}

function normalizeSources(raw: unknown): SourceItem[] {
  if (!Array.isArray(raw)) return [];
  const items: SourceItem[] = [];
  for (const item of raw) {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const name = String(rec.name ?? rec.label ?? "المصدر").trim();
      const url = String(rec.url ?? "").trim();
      if (url.startsWith("https://") || url.startsWith("http://")) {
        items.push({ name, url });
      }
    }
  }
  return items;
}

function toIsoString(value: unknown): string {
  if (!value) return new Date("2026-12-21T08:00:00Z").toISOString();
  if (value instanceof Date) return value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
}

function readingMinutesFromText(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}

function renderMarkdown(markdown: string): string {
  marked.setOptions({ gfm: true, breaks: false });
  const rawHtml = marked.parse(markdown, { async: false }) as string;
  const cleanHtml = sanitizeHtml(rawHtml, {
    allowedTags: [
      "h2", "h3", "p", "ul", "ol", "li", "strong", "em", "blockquote",
      "a", "table", "thead", "tbody", "tr", "th", "td", "hr",
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      th: ["scope"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: (tagName, attribs) => {
        const href = attribs.href || "";
        const isExternal = href.startsWith("http://") || href.startsWith("https://");
        return {
          tagName,
          attribs: {
            ...attribs,
            ...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {}),
          },
        };
      },
    },
  });

  // تغليف الجداول بصندوق قابل للتمرير أفقياً على شاشات الهواتف الصغيرة
  return cleanHtml
    .replace(/<table>/g, '<div class="table-scroll"><table>')
    .replace(/<\/table>/g, "</table></div>");
}

function readArticlesFromDisk(): Article[] {
  if (!fs.existsSync(CONTENT_DIR)) return [];
  const files = fs.readdirSync(CONTENT_DIR).filter((f) => f.endsWith(".md"));
  const articles: Article[] = [];

  for (const file of files) {
    const raw = fs.readFileSync(path.join(CONTENT_DIR, file), "utf8");
    const { data, content } = matter(raw);
    if (data.draft === true) continue; // مسودة غير منشورة: لا تظهر للزوار

    const slug = String(data.slug || file.replace(/\.md$/, "")).trim();
    const plainText = content
      .replace(/[#>*_`|\-\[\]()]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    articles.push({
      slug,
      title: String(data.title || "خبر بدون عنوان"),
      excerpt: String(data.excerpt || plainText.slice(0, 160) || ""),
      category: String(data.category || "local"),
      date: toIsoString(data.date),
      updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
      author: String(data.author || "فريق تحرير المدرج"),
      image: String(data.image || "/images/news/derby-stadium-lights.jpg"),
      imageAlt: String(data.imageAlt || data.title || "صورة توضيحية"),
      featured: Boolean(data.featured),
      tags: normalizeTags(data.tags),
      sources: normalizeSources(data.sources),
      readingMinutes: readingMinutesFromText(plainText),
      html: renderMarkdown(content),
      searchText: `${data.title || ""} ${data.excerpt || ""} ${(normalizeTags(data.tags) || []).join(" ")} ${plainText}`.toLowerCase(),
    });
  }

  return articles.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export function toSummary(article: Article): ArticleSummary {
  const { html: _html, sources: _sources, searchText: _st, ...summary } = article;
  return summary;
}

export function getAllArticles(): ArticleSummary[] {
  return readArticlesFromDisk().map(toSummary);
}

export function getFullArticles(): Article[] {
  return readArticlesFromDisk();
}

export function getArticleBySlug(slug: string): Article | undefined {
  return readArticlesFromDisk().find((a) => a.slug === slug);
}

export function getArticlesByCategory(categorySlug: string): ArticleSummary[] {
  return getAllArticles().filter((a) => a.category === categorySlug);
}

export function getRelatedArticles(article: Article, limit = 3): ArticleSummary[] {
  const all = getAllArticles().filter((a) => a.slug !== article.slug);
  const scored = all.map((a) => {
    let score = a.category === article.category ? 3 : 0;
    for (const tag of a.tags) {
      if (article.tags.includes(tag)) score += 2;
    }
    return { a, score };
  });
  scored.sort((x, y) => y.score - x.score);
  return scored.slice(0, limit).map((s) => s.a);
}

export function searchArticles(query: string): ArticleSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/).filter(Boolean);
  return readArticlesFromDisk()
    .filter((a) => terms.every((t) => a.searchText.includes(t)))
    .map(toSummary);
}

export { getCategory };
