import Link from "next/link";
import { Clock } from "lucide-react";
import { getCategory } from "@/lib/categories";
import { formatArabicDate } from "@/lib/format";
import type { ArticleSummary } from "@/lib/content";

export function ArticleCard({ article, badgeOverride }: { article: ArticleSummary; badgeOverride?: string }) {
  const category = getCategory(article.category);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <Link href={`/news/${article.slug}`} className="relative block aspect-[16/10] overflow-hidden bg-slate-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={article.image}
          alt={article.imageAlt}
          loading="lazy"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />
        <span className={`absolute right-3 top-3 rounded-full px-3 py-1 text-[11px] font-extrabold text-white shadow ${category.accent}`}>
          {badgeOverride || category.shortName}
        </span>
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <Link href={`/news/${article.slug}`}>
          <h3 className="text-lg font-extrabold leading-snug text-slate-900 transition group-hover:text-brand-700">
            {article.title}
          </h3>
        </Link>
        <p className="mt-2.5 line-clamp-3 text-sm leading-7 text-slate-600">{article.excerpt}</p>
        <div className="mt-auto flex items-center justify-between pt-4 text-xs font-semibold text-slate-500">
          <span>{formatArabicDate(article.date)}</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {article.readingMinutes} دق قراءة
          </span>
        </div>
      </div>
    </article>
  );
}

export function MiniArticleItem({ article, rank }: { article: ArticleSummary; rank?: number }) {
  return (
    <Link
      href={`/news/${article.slug}`}
      className="group flex items-center gap-3 rounded-xl p-2 transition hover:bg-slate-50"
    >
      {rank !== undefined ? (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-base font-black text-brand-800">
          {rank}
        </span>
      ) : (
        <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-slate-100">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={article.image} alt="" loading="lazy" className="h-full w-full object-cover" />
        </div>
      )}
      <div>
        <p className="line-clamp-2 text-sm font-bold leading-6 text-slate-800 group-hover:text-brand-700">{article.title}</p>
        <p className="mt-1 text-[11px] font-semibold text-slate-500">{formatArabicDate(article.date)}</p>
      </div>
    </Link>
  );
}
