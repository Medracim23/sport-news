import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Newspaper } from "lucide-react";
import { categories, getCategory, isValidCategory } from "@/lib/categories";
import { getArticlesByCategory, getAllArticles } from "@/lib/content";
import { ArticleCard } from "@/components/article-card";
import { AdSlot } from "@/components/ad-slot";

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return categories.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  if (!isValidCategory(slug)) return { title: "القسم غير موجود" };
  const cat = getCategory(slug);
  return {
    title: `${cat.name} — أخبار وتغطيات`,
    description: cat.description,
    alternates: { canonical: `/category/${cat.slug}/` },
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;
  if (!isValidCategory(slug)) notFound();

  const cat = getCategory(slug);
  const articles = getArticlesByCategory(slug);
  const others = getAllArticles().filter((a) => a.category !== slug).slice(0, 3);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="rounded-3xl bg-gradient-to-l from-brand-950 via-brand-900 to-brand-800 p-6 text-white sm:p-10">
        <nav className="mb-3 flex items-center gap-2 text-xs font-semibold text-emerald-100/80">
          <Link href="/" className="hover:text-white">
            الرئيسية
          </Link>
          <span>/</span>
          <span className="text-amber-300">{cat.name}</span>
        </nav>
        <h1 className="text-3xl font-black sm:text-4xl">{cat.name}</h1>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-emerald-50 sm:text-base">{cat.description}</p>
      </div>

      <div className="mt-8">
        <AdSlot placement="top" className="mb-8" />

        {articles.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <Newspaper className="mx-auto h-10 w-10 text-slate-400" />
            <h2 className="mt-3 text-lg font-black text-slate-800">لا توجد مقالات منشورة في هذا القسم حالياً</h2>
            <p className="mt-2 text-sm text-slate-500">نعمل على تجهيز محتوى جديد قريباً. تصفح بقية أقسام الموقع في انتظار التغطية القادمة.</p>
          </div>
        )}
      </div>

      {others.length > 0 && (
        <section className="mt-16 border-t border-slate-200 pt-8">
          <h2 className="mb-6 text-xl font-black text-slate-900">قد يهمك أيضاً في بقية الأقسام</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
