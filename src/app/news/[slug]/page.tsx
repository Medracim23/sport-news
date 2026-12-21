import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Calendar, Clock, ExternalLink, User, BookOpen, Send } from "lucide-react";
import { getAllArticles, getArticleBySlug, getRelatedArticles } from "@/lib/content";
import { getCategory } from "@/lib/categories";
import { formatArabicDate } from "@/lib/format";
import { getSiteUrl } from "@/lib/site-url";
import { ArticleCard } from "@/components/article-card";
import { AdSlot } from "@/components/ad-slot";
import { ShareButtons } from "@/components/share-buttons";
import { AffiliateBox } from "@/components/affiliate-box";
import { siteConfig } from "@/config/site";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return getAllArticles().map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = getArticleBySlug(slug);
  if (!article) return { title: "المقال غير موجود" };

  return {
    title: article.title,
    description: article.excerpt,
    alternates: { canonical: `/news/${article.slug}/` },
    openGraph: {
      type: "article",
      locale: siteConfig.defaultLocale,
      title: article.title,
      description: article.excerpt,
      publishedTime: article.date,
      modifiedTime: article.updatedAt || article.date,
      section: getCategory(article.category).name,
      tags: article.tags,
      images: [{ url: article.image, width: 1200, height: 675, alt: article.imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title: article.title,
      description: article.excerpt,
      images: [article.image],
    },
  };
}

export default async function ArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const article = getArticleBySlug(slug);
  if (!article) notFound();

  const category = getCategory(article.category);
  const related = getRelatedArticles(article, 3);
  const siteUrl = await getSiteUrl();
  const articleUrl = `${siteUrl}/news/${article.slug}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description: article.excerpt,
    datePublished: article.date,
    dateModified: article.updatedAt || article.date,
    inLanguage: "ar",
    mainEntityOfPage: { "@type": "WebPage", "@id": articleUrl },
    image: [`${siteUrl}${article.image}`],
    author: { "@type": "Organization", name: article.author, url: siteUrl },
    publisher: {
      "@type": "Organization",
      name: siteConfig.name,
      url: siteUrl,
      logo: {
        "@type": "ImageObject",
        url: `${siteUrl}/icon.svg`,
      },
    },
    articleSection: category.name,
    keywords: article.tags.join(", "),
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="grid gap-10 lg:grid-cols-12">
        <article className="lg:col-span-8">
          {/* مسار التنقل */}
          <nav aria-label="مسار التنقل" className="mb-5 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
            <Link href="/" className="hover:text-brand-700">
              الرئيسية
            </Link>
            <span>/</span>
            <Link href={`/category/${category.slug}`} className="hover:text-brand-700">
              {category.name}
            </Link>
          </nav>

          <Link
            href={`/category/${category.slug}`}
            className={`inline-block rounded-full px-3.5 py-1 text-xs font-extrabold text-white ${category.accent}`}
          >
            {category.name}
          </Link>

          <h1 className="mt-4 text-2xl font-black leading-[1.5] text-slate-950 sm:text-4xl sm:leading-[1.45]">
            {article.title}
          </h1>

          <p className="mt-4 text-base font-medium leading-8 text-slate-600 sm:text-lg">{article.excerpt}</p>

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-slate-200 py-4 text-xs font-bold text-slate-600 sm:text-sm">
            <span className="flex items-center gap-1.5 text-brand-900">
              <User className="h-4 w-4" />
              {article.author}
            </span>
            <span className="flex items-center gap-1.5">
              <Calendar className="h-4 w-4" />
              {formatArabicDate(article.date, true)}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="h-4 w-4" />
              {article.readingMinutes} دقائق قراءة
            </span>
          </div>

          <figure className="mt-6 overflow-hidden rounded-3xl bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={article.image} alt={article.imageAlt} className="w-full max-h-[540px] object-cover" />
            <figcaption className="bg-slate-50 px-4 py-2 text-left text-[11px] text-slate-500">صورة توضيحية</figcaption>
          </figure>

          <div className="article-prose mt-8" dangerouslySetInnerHTML={{ __html: article.html }} />

          {article.category === "gear" && <AffiliateBox />}

          <AdSlot placement="inArticle" slotId="" className="mt-10" />

          {/* المصادر */}
          {article.sources.length > 0 && (
            <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-base font-black text-slate-900 sm:text-lg">
                <BookOpen className="h-5 w-5 text-brand-700" />
                المصادر المرجعية للمعلومات الواردة في هذا المقال
              </h2>
              <p className="mt-2 text-xs leading-6 text-slate-500">
                أعددنا هذا المحتوى بصياغة وتحليل خاصين بالموقع اعتماداً على البيانات والمعلومات المنشورة في المصادر التالية (تُفتح الروابط في نافذة جديدة):
              </p>
              <ul className="mt-4 space-y-2.5">
                {article.sources.map((src, idx) => (
                  <li key={idx} className="text-xs sm:text-sm">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1.5 font-semibold text-brand-700 hover:text-brand-900 hover:underline"
                    >
                      <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0" />
                      <span>
                        {idx + 1}. {src.name}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* الوسوم */}
          {article.tags.length > 0 && (
            <div className="mt-8 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500">الوسوم:</span>
              {article.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/search?q=${encodeURIComponent(tag)}`}
                  className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-brand-50 hover:text-brand-800"
                >
                  #{tag}
                </Link>
              ))}
            </div>
          )}

          <div className="mt-8">
            <ShareButtons title={article.title} slug={article.slug} />
          </div>

          {siteConfig.telegramUrl && (
            <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-3xl bg-sky-50 p-6 text-center sm:flex-row sm:text-right">
              <div>
                <h3 className="text-lg font-black text-slate-900">تصلك مواعيد المباريات وأهم الأخبار أولاً بأول؟</h3>
                <p className="mt-1 text-sm text-slate-600">انضم إلى قناتنا الرسمية على تيليجرام وتابع كل جديد في بث حي من محررينا.</p>
              </div>
              <a
                href={siteConfig.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-2 rounded-2xl bg-sky-500 px-6 py-3 text-sm font-black text-white hover:bg-sky-600"
              >
                <Send className="h-4 w-4" />
                الانضمام للقناة
              </a>
            </div>
          )}
        </article>

        {/* الشريط الجانبي للمقال */}
        <aside className="space-y-8 lg:col-span-4">
          <div className="rounded-3xl bg-brand-900 p-6 text-white">
            <h3 className="text-lg font-black">جدول المباريات والترتيب</h3>
            <p className="mt-2 text-sm leading-7 text-emerald-100">
              تابع مواعيد أهم مواجهات الرابطة الأولى هذا الأسبوع وتعرف على ترتيب الفريق المفضل لديك في جدول كامل محدث.
            </p>
            <Link
              href="/matches"
              className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-amber-400 px-4 py-3 text-sm font-black text-brand-950 hover:bg-amber-300"
            >
              افتح جدول الترتيب الكامل
            </Link>
          </div>

          <AdSlot placement="sidebar" />

          <div className="rounded-3xl border border-slate-200 bg-white p-5">
            <h3 className="mb-4 text-base font-black text-slate-900">مواضيع تهمك اليوم</h3>
            <div className="space-y-4">
              {getAllArticles()
                .filter((a) => a.slug !== article.slug)
                .slice(0, 4)
                .map((item) => (
                  <Link key={item.slug} href={`/news/${item.slug}`} className="group flex gap-3 border-b border-slate-100 pb-4 last:border-0 last:pb-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.image} alt="" loading="lazy" className="h-16 w-20 shrink-0 rounded-lg object-cover" />
                    <p className="line-clamp-3 text-xs font-bold leading-6 text-slate-800 group-hover:text-brand-700">{item.title}</p>
                  </Link>
                ))}
            </div>
          </div>
        </aside>
      </div>

      {/* مقالات ذات صلة */}
      {related.length > 0 && (
        <section className="mt-16 border-t border-slate-200 pt-10">
          <h2 className="mb-6 text-xl font-black text-slate-900 sm:text-2xl">مقالات ذات صلة قد تعجبك</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <ArticleCard key={item.slug} article={item} />
            ))}
          </div>
        </section>
      )}

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </div>
  );
}
