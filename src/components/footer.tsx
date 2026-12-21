import Link from "next/link";
import { Mail, ShieldCheck, Rss, Send } from "lucide-react";
import { categories } from "@/lib/categories";
import { siteConfig } from "@/config/site";
import { Logo } from "./logo";

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 bg-brand-950 text-slate-200">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <Link href="/">
              <Logo dark />
            </Link>
            <p className="mt-4 text-sm leading-7 text-slate-300">{siteConfig.description}</p>
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-white/5 p-3 text-xs leading-6 text-emerald-100">
              <ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{siteConfig.editorialNotice}</span>
            </div>
          </div>

          <div>
            <h3 className="text-base font-extrabold text-white">أقسام الموقع</h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {categories.map((c) => (
                <li key={c.slug}>
                  <Link href={`/category/${c.slug}`} className="hover:text-emerald-300">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-base font-extrabold text-white">روابط تهمك</h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link href="/matches" className="hover:text-emerald-300">
                  المواعيد والترتيب الكامل
                </Link>
              </li>
              <li>
                <Link href="/advertise" className="font-bold text-amber-300 hover:text-amber-200">
                  أعلن معنا — للرعاة والمعلنين
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-emerald-300">
                  من نحن وسياستنا التحريرية
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-emerald-300">
                  اتصل بنا / مراسلة التحرير
                </Link>
              </li>
              <li>
                <a href="/feed.xml" className="inline-flex items-center gap-1.5 hover:text-emerald-300">
                  <Rss className="h-3.5 w-3.5" />
                  خلاصة الأخبار RSS
                </a>
              </li>
              <li>
                <a href="/sitemap.xml" className="hover:text-emerald-300">
                  خريطة الموقع
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-base font-extrabold text-white">للإعلان والشراكات</h3>
            <p className="mt-3 text-sm leading-7 text-slate-300">
              تبحث عن الوصول لشغف الكرة في مدينتك؟ أرسل لنا اسم نشاطك وعروضك لنقترح عليك الرعاية المناسبة.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/advertise"
                className="rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black text-brand-950 hover:bg-amber-300"
              >
                اكتشف باقات الرعاية
              </Link>
              {siteConfig.email && siteConfig.email !== "contact@example.com" ? (
                <a
                  href={`mailto:${siteConfig.email}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20"
                >
                  <Mail className="h-4 w-4" />
                  راسلنا بالبريد
                </a>
              ) : (
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20"
                >
                  <Mail className="h-4 w-4" />
                  راسلنا عبر نموذج التواصل
                </Link>
              )}
            </div>
            {siteConfig.telegramUrl && (
              <a
                href={siteConfig.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-sky-300 hover:text-sky-200"
              >
                <Send className="h-3.5 w-3.5" />
                انضم لقناتنا على تيليجرام
              </a>
            )}
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>
            © {year} موقع {siteConfig.name}. جميع الحقوق محفوظة. — الصور التوضيحية المستخدمة لا تُظهر شعارات الأندية وهي لأغراض بصرية عامة.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/privacy" className="hover:text-emerald-300">
              سياسة الخصوصية وملفات الارتباط
            </Link>
            <Link href="/terms" className="hover:text-emerald-300">
              شروط الاستخدام
            </Link>
            <Link href="/disclaimer" className="hover:text-emerald-300">
              حقوق النشر والبث
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
