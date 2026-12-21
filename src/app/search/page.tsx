import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllArticles } from "@/lib/content";
import { SearchView } from "@/components/search-view";

export const metadata: Metadata = {
  title: "البحث في الموقع",
  description: "ابحث في أخبار الكرة الجزائرية والأفريقية والمقالات المنشورة.",
  alternates: { canonical: "/search/" },
};

export default function SearchPage() {
  const articles = getAllArticles();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense fallback={<div className="rounded-3xl bg-white p-12 text-center font-bold text-slate-500">جاري تجهيز محرك البحث...</div>}>
        <SearchView articles={articles} />
      </Suspense>
    </div>
  );
}
