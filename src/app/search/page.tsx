import type { Metadata } from "next";
import Link from "next/link";
import { Search, SearchX } from "lucide-react";
import { searchArticles, getAllArticles } from "@/lib/content";
import { ArticleCard } from "@/components/article-card";
import { categories } from "@/lib/categories";

export const metadata: Metadata = {
  title: "البحث في الموقع",
  description: "ابحث في أخبار الكرة الجزائرية والأفريقية والمقالات المنشورة.",
  alternates: { canonical: "/search" },
};

interface SearchPageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { q = "" } = await searchParams;
  const query = q.trim();
  const results = query ? searchArticles(query) : [];
  const suggestions = getAllArticles().slice(0, 3);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-10">
        <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">ابحث في أخبار موقع «المدرج»</h1>
        <p className="mt-2 text-sm text-slate-500">جرّب البحث باسم فريق (مثل «مولودية الجزائر»، «الشبيبة») أو موضوع («التورف»، «المونديال»).</p>

        <form action="/search" method="get" className="mt-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="اكتب كلمة البحث هنا..."
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 py-3.5 pr-12 pl-4 text-base font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white"
              autoFocus={!query}
            />
          </div>
          <button
            type="submit"
            className="rounded-2xl bg-brand-900 px-8 py-3.5 text-base font-black text-white transition hover:bg-brand-700"
          >
            بحث
          </button>
        </form>

        {/* اقتراحات سريعة */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
          <span>كلمات مقترحة:</span>
          {["شباب بلوزداد", "مولودية الجزائر", "التورف", "اليابان"].map((tag) => (
            <Link
              key={tag}
              href={`/search?q=${encodeURIComponent(tag)}`}
              className="rounded-full bg-brand-50 px-3 py-1 text-brand-800 hover:bg-brand-100"
            >
              {tag}
            </Link>
          ))}
        </div>
      </div>

      {query ? (
        <section className="mt-8">
          <p className="mb-5 text-sm font-bold text-slate-600">
            نتائج البحث عن «<span className="text-brand-800">{query}</span>»: {results.length} مقال
          </p>
          {results.length > 0 ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((a) => (
                <ArticleCard key={a.slug} article={a} />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <SearchX className="mx-auto h-12 w-12 text-slate-400" />
              <h2 className="mt-3 text-lg font-black text-slate-800">لم نجد مقالات مطابقة لهذه الكلمات</h2>
              <p className="mt-2 text-sm text-slate-500">جرّب استخدام كلمة أقصر أو اسم الفريق دون حروف زائدة (مثلاً «أقبو» بدلاً من جملة كاملة).</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {categories.map((c) => (
                  <Link
                    key={c.slug}
                    href={`/category/${c.slug}`}
                    className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-brand-50 hover:text-brand-800"
                  >
                    تصفح قسم {c.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="mt-10">
          <h2 className="mb-5 text-xl font-black text-slate-900">أحدث مقالاتنا المنشورة</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {suggestions.map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
