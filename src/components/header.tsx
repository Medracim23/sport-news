"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, Search, Tv, Megaphone, Send } from "lucide-react";
import { categories } from "@/lib/categories";
import { siteConfig } from "@/config/site";
import { Logo } from "./logo";

export function Header({ todayLabel }: { todayLabel: string }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const navItems = [
    { href: "/", label: "الرئيسية" },
    { href: "/category/local", label: categories[0].shortName },
    { href: "/category/africa", label: categories[1].shortName },
    { href: "/category/national", label: categories[2].shortName },
    { href: "/category/analysis", label: categories[3].shortName },
    { href: "/category/gear", label: categories[4].shortName },
    { href: "/matches", label: "المواعيد والترتيب" },
  ];

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <header className="w-full">
      {/* الشريط العلوي الصغير */}
      <div className="bg-brand-950 text-xs text-emerald-50/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-2 sm:px-6">
          <p className="font-semibold">اليوم: {todayLabel}</p>
          <div className="flex items-center gap-4">
            <Link href="/matches" className="hidden items-center gap-1 hover:text-emerald-300 sm:inline-flex">
              <Tv className="h-3.5 w-3.5" />
              مواعيد وقنوات المباريات
            </Link>
            <Link href="/advertise" className="font-bold text-amber-300 hover:text-amber-200">
              أعلن معنا
            </Link>
            <Link href="/contact" className="hidden hover:text-emerald-300 sm:inline">
              اتصل بنا
            </Link>
          </div>
        </div>
      </div>

      {/* القائمة الرئيسية الثابتة */}
      <div className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" aria-label={`${siteConfig.name} — الرئيسية`}>
            <Logo />
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="التنقل الرئيسي">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3 py-2 text-[15px] font-bold transition ${
                  isActive(item.href)
                    ? "bg-brand-50 text-brand-800"
                    : "text-slate-700 hover:bg-slate-100 hover:text-brand-800"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/search"
              aria-label="بحث في الموقع"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 transition hover:bg-slate-50 hover:text-brand-700"
            >
              <Search className="h-5 w-5" />
            </Link>
            {siteConfig.telegramUrl && (
              <a
                href={siteConfig.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden h-10 items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 text-sm font-bold text-white transition hover:bg-sky-600 sm:inline-flex"
              >
                <Send className="h-4 w-4" />
                قناتنا
              </a>
            )}
            <Link
              href="/advertise"
              className="hidden items-center gap-1.5 rounded-xl bg-brand-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 sm:inline-flex"
            >
              <Megaphone className="h-4 w-4" />
              أعلن معنا
            </Link>
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-label={open ? "إغلاق القائمة" : "فتح القائمة"}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-800 lg:hidden"
            >
              {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>

        {open && (
          <nav className="border-t border-slate-100 bg-white px-4 pb-5 pt-2 shadow-lg lg:hidden" aria-label="قائمة الهاتف">
            <div className="grid grid-cols-1 gap-1">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`rounded-lg px-3 py-3 text-base font-bold ${
                    isActive(item.href) ? "bg-brand-50 text-brand-800" : "text-slate-800 hover:bg-slate-50"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <Link
                href="/advertise"
                onClick={() => setOpen(false)}
                className="flex-1 rounded-xl bg-brand-900 px-4 py-2.5 text-center text-sm font-bold text-white"
              >
                أعلن معنا
              </Link>
              <Link
                href="/about"
                onClick={() => setOpen(false)}
                className="flex-1 rounded-xl bg-slate-100 px-4 py-2.5 text-center text-sm font-bold text-slate-800"
              >
                من نحن
              </Link>
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}
