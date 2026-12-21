import Link from "next/link";
import { ArrowLeft, CalendarDays, Clock, Flame, MapPin, Radio, Send, ShieldCheck, Trophy } from "lucide-react";
import { getAllArticles } from "@/lib/content";
import { getCategory, categories } from "@/lib/categories";
import { formatArabicDate } from "@/lib/format";
import { ArticleCard, MiniArticleItem } from "@/components/article-card";
import { AdSlot } from "@/components/ad-slot";
import matchesData from "@/data/matches.json";
import { siteConfig } from "@/config/site";

export default function HomePage() {
  const all = getAllArticles();
  const hero = all.find((a) => a.featured) || all[0];
  const sideStories = all.filter((a) => a.slug !== hero?.slug).slice(0, 2);
  const heroTagNews = all.slice(0, 5);
  const latestNews = all.filter((a) => ["local", "africa", "national"].includes(a.category) && a.slug !== hero?.slug);
  const guidesAndAnalysis = all.filter((a) => ["gear", "analysis"].includes(a.category));
  const editorPicks = all.slice(0, 5);
  const mainStandings = matchesData.standings.slice(0, 6);
  const mainFixtures = matchesData.fixtures.filter((f) => f.highlight).slice(0, 2);
  const hasChannel = Boolean(siteConfig.telegramUrl || siteConfig.whatsappChannelUrl);

  return (
    <div>
      {/* شريط أبرز العناوين */}
      <div className="border-b border-emerald-100 bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-3 overflow-x-auto px-4 py-3 sm:px-6">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-black text-white">
            <Flame className="h-3.5 w-3.5" />
            مهم الآن
          </span>
          <div className="flex items-center gap-5 whitespace-nowrap text-xs font-bold text-slate-700 sm:text-sm">
            {heroTagNews.map((item) => (
              <Link key={item.slug} href={`/news/${item.slug}`} className="hover:text-brand-700 hover:underline">
                • {item.title}
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {/* قسم الواجهة الرئيسي (Hero) */}
        {hero && (
          <section className="grid gap-5 lg:grid-cols-12">
            <Link
              href={`/news/${hero.slug}`}
              className="group relative block min-h-[360px] overflow-hidden rounded-3xl bg-brand-950 shadow-lg lg:col-span-8 lg:min-h-[480px]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={hero.image}
                alt={hero.imageAlt}
                className="absolute inset-0 h-full w-full object-cover opacity-90 transition duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-extrabold text-white ${getCategory(hero.category).accent}`}>
                    {getCategory(hero.category).name}
                  </span>
                  <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-brand-950">قمة الأسبوع</span>
                </div>
                <h1 className="max-w-3xl text-2xl font-black leading-snug text-white sm:text-4xl sm:leading-[1.45]">
                  {hero.title}
                </h1>
                <p className="mt-3 line-clamp-2 max-w-2xl text-sm leading-7 text-slate-200 sm:text-base">
                  {hero.excerpt}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-4 text-xs font-bold text-emerald-200 sm:text-sm">
                  <span>{formatArabicDate(hero.date, true)}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-4 w-4" />
                    قراءة {hero.readingMinutes} دقائق
                  </span>
                  <span className="mr-auto inline-flex items-center gap-1 rounded-full bg-white/15 px-4 py-1.5 text-white backdrop-blur group-hover:bg-emerald-600">
                    اقرأ المقال كاملاً <ArrowLeft className="h-4 w-4" />
                  </span>
                </div>
              </div>
            </Link>

            <div className="flex flex-col gap-5 lg:col-span-4">
              {sideStories.map((story) => (
                <Link
                  key={story.slug}
                  href={`/news/${story.slug}`}
                  className="group flex flex-1 flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md"
                >
                  <div className="relative h-40 overflow-hidden sm:h-48 lg:h-36">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={story.image}
                      alt={story.imageAlt}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    <span className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white ${getCategory(story.category).accent}`}>
                      {getCategory(story.category).shortName}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-center p-4 sm:p-5">
                    <h2 className="text-base font-extrabold leading-snug text-slate-900 group-hover:text-brand-700 sm:text-lg">
                      {story.title}
                    </h2>
                    <p className="mt-1.5 text-xs font-semibold text-slate-500">{formatArabicDate(story.date)}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* أزرار تصفح الأقسام السريعة */}
        <section className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Link
            href="/matches"
            className="col-span-2 flex items-center justify-between rounded-2xl bg-brand-900 p-4 text-white shadow-sm transition hover:bg-brand-800 sm:col-span-3 lg:col-span-1 lg:flex-col lg:items-start"
          >
            <Trophy className="mb-0 h-5 w-5 text-amber-300 lg:mb-2" />
            <div>
              <p className="text-sm font-black">المواعيد والترتيب</p>
              <p className="hidden text-[11px] text-emerald-100 lg:block">جدول كامل لـ16 نادياً</p>
            </div>
          </Link>
          {categories.map((c) => (
            <Link
              key={c.slug}
              href={`/category/${c.slug}`}
              className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-emerald-300 hover:shadow-sm"
            >
              <p className="text-sm font-black text-slate-900">{c.name}</p>
              <p className="mt-1 line-clamp-2 hidden text-[11px] leading-5 text-slate-500 sm:block">{c.description}</p>
            </Link>
          ))}
        </section>

        {/* المحتوى الرئيسي والشريط الجانبي */}
        <div className="mt-10 grid gap-8 lg:grid-cols-12">
          {/* العمود الرئيسي */}
          <div className="space-y-12 lg:col-span-8">
            <AdSlot placement="top" slotId="" />

            {latestNews.length > 0 && (
              <section>
                <div className="mb-5 flex items-center justify-between border-b-2 border-brand-900/10 pb-3">
                  <h2 className="flex items-center gap-2 text-xl font-black text-brand-950 sm:text-2xl">
                    <span className="h-6 w-2 rounded-full bg-emerald-600" />
                    أحدث الأخبار والتغطيات
                  </h2>
                  <Link href="/category/local" className="text-xs font-bold text-brand-700 hover:underline sm:text-sm">
                    كل أخبار الرابطة ←
                  </Link>
                </div>
                <div className="grid gap-6 sm:grid-cols-2">
                  {latestNews.slice(0, 4).map((article) => (
                    <ArticleCard key={article.slug} article={article} />
                  ))}
                </div>
              </section>
            )}

            {guidesAndAnalysis.length > 0 && (
              <section className="rounded-3xl bg-gradient-to-b from-slate-900 to-brand-950 p-6 text-white sm:p-8">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-amber-300">بعيداً عن الأرقام وحدها</span>
                    <h2 className="mt-1 text-xl font-black sm:text-2xl">تحليلات وأدلة للاعبين والمشجعين</h2>
                  </div>
                  <div className="flex gap-2 text-xs font-bold">
                    <Link href="/category/analysis" className="rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20">
                      تحليلات
                    </Link>
                    <Link href="/category/gear" className="rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20">
                      معدات ولياقة
                    </Link>
                  </div>
                </div>
                <div className="grid gap-5 sm:grid-cols-3">
                  {guidesAndAnalysis.slice(0, 3).map((article) => (
                    <Link key={article.slug} href={`/news/${article.slug}`} className="group block rounded-2xl bg-white/5 p-3 transition hover:bg-white/10">
                      <div className="mb-3 aspect-[16/10] overflow-hidden rounded-xl">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={article.image} alt={article.imageAlt} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                      </div>
                      <h3 className="text-sm font-extrabold leading-7 text-white group-hover:text-amber-300">{article.title}</h3>
                      <p className="mt-2 line-clamp-2 text-xs leading-6 text-slate-300">{article.excerpt}</p>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            <section className="rounded-3xl border border-emerald-100 bg-emerald-50/70 p-6 sm:p-7">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="text-xs font-black text-emerald-700">تفكّر في الإعلان لنشاطك التجاري؟</span>
                  <h3 className="mt-1 text-lg font-black text-brand-950 sm:text-xl">رعايات شهرية بسيطة وواضحة للمحلات الرياضية والأكاديميات</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    بنرات دائمة على الموقع + مقال تعريفي مكتوب بشكل احترافي مع وسم إعلاني شفاف. جرّب كيف سيبدو إعلانك بنفسك.
                  </p>
                </div>
                <Link
                  href="/advertise"
                  className="inline-flex shrink-0 items-center justify-center rounded-2xl bg-brand-900 px-5 py-3 text-sm font-black text-white transition hover:bg-brand-700"
                >
                  صفحة «أعلن معنا»
                </Link>
              </div>
            </section>
          </div>

          {/* الشريط الجانبي */}
          <aside className="space-y-7 lg:col-span-4">
            {/* مباريات قادمة بارزة */}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-lg font-black text-slate-900">
                  <Radio className="h-5 w-5 text-emerald-600" />
                  أبرز المواعيد القادمة
                </h3>
                <Link href="/matches" className="text-xs font-bold text-brand-700 hover:underline">
                  الجميع
                </Link>
              </div>
              <div className="space-y-3">
                {mainFixtures.map((m, idx) => (
                  <div key={idx} className={`rounded-2xl p-4 ${m.highlight ? "bg-emerald-50/80 border border-emerald-100" : "bg-slate-50"}`}>
                    <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700">
                      <span>{m.competition}</span>
                      <span>{m.time || "التوقيت لاحقاً"}</span>
                    </div>
                    <div className="mt-2.5 text-center text-sm font-black text-slate-900">
                      <p>{m.home}</p>
                      <p className="my-0.5 text-[10px] font-bold text-slate-400">ضد</p>
                      <p>{m.away}</p>
                    </div>
                    <p className="mt-2 flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-600">
                      <CalendarDays className="h-3 w-3" />
                      {m.dateLabel}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* جدول الصدارة المصغر */}
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="bg-brand-900 px-5 py-4 text-white">
                <h3 className="flex items-center gap-2 text-base font-black">
                  <Trophy className="h-4 w-4 text-amber-300" />
                  صدارة الرابطة الأولى
                </h3>
                <p className="mt-1 text-[11px] text-emerald-100">الموسم {matchesData.season} — تحديث {matchesData.updatedLabel}</p>
              </div>
              <div className="p-2">
                <table className="w-full text-right text-sm">
                  <thead>
                    <tr className="text-[11px] text-slate-400">
                      <th className="px-2 py-2 font-bold">#</th>
                      <th className="px-2 py-2 font-bold">الفريق</th>
                      <th className="px-2 py-2 text-center font-bold">لعب</th>
                      <th className="px-2 py-2 text-center font-bold">نقاط</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {mainStandings.map((row) => (
                      <tr key={row.team} className="border-b border-slate-50 last:border-none">
                        <td className="px-2 py-2.5 text-xs font-bold text-slate-500">{row.pos}</td>
                        <td className="px-2 py-2.5 text-xs font-bold text-slate-800 sm:text-sm">{row.team}</td>
                        <td className="px-2 py-2.5 text-center text-xs text-slate-500">{row.played}</td>
                        <td className="px-2 py-2.5 text-center">
                          <span className="inline-block min-w-7 rounded-lg bg-brand-50 px-2 py-0.5 text-xs font-black text-brand-800">
                            {row.points}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-slate-100 p-3 text-center">
                <Link href="/matches" className="text-xs font-extrabold text-brand-700 hover:underline">
                  عرض جدول الترتيب الكامل (16 فريقاً) ←
                </Link>
              </div>
            </div>

            {/* صندوق قناة التنبيهات / المجتمع */}
            {hasChannel ? (
              <div className="rounded-3xl bg-gradient-to-br from-sky-500 to-sky-700 p-6 text-white shadow-md">
                <Send className="h-8 w-8 text-sky-100" />
                <h3 className="mt-3 text-xl font-black">وصل خبرك لقناتك مباشرة!</h3>
                <p className="mt-2 text-sm leading-7 text-sky-50">
                  اشترك في قناتنا الرسمية لتصلك مواعيد المباريات، التشكيلات وأهم الأخبار فور نشرها.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  {siteConfig.telegramUrl && (
                    <a
                      href={siteConfig.telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl bg-white px-4 py-3 text-center text-sm font-black text-sky-700 shadow-sm transition hover:bg-sky-50"
                    >
                      انضم لقناة تيليجرام ←
                    </a>
                  )}
                  {siteConfig.whatsappChannelUrl && (
                    <a
                      href={siteConfig.whatsappChannelUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl bg-[#25D366] px-4 py-3 text-center text-sm font-black text-white shadow-sm transition hover:opacity-90"
                    >
                      متابعة قناة واتساب ←
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-3xl bg-gradient-to-br from-brand-900 to-brand-800 p-6 text-white">
                <ShieldCheck className="h-8 w-8 text-emerald-300" />
                <h3 className="mt-3 text-lg font-black">وعدنا التحريري للقراء</h3>
                <p className="mt-2 text-sm leading-7 text-emerald-50">
                  نكتب الأخبار بأسلوبنا، نذكر مصادر المعلومات أسفل كل مقال، ولا ننشر شائعات انتقالات بلا مصدر أو روابط بث غير قانونية.
                </p>
                <Link
                  href="/about"
                  className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200"
                >
                  اقرأ المزيد عن «المدرج» <ArrowLeft className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            <AdSlot placement="sidebar" />

            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="border-b border-slate-100 px-2 pb-3 text-base font-black text-slate-900">مختارات المحررين</h3>
              <div className="mt-2 space-y-1">
                {editorPicks.map((article, i) => (
                  <MiniArticleItem key={article.slug} article={article} rank={i + 1} />
                ))}
              </div>
            </div>
          </aside>
        </div>

        {/* بنر ثابت للمزيد من الثقة حول القراءة */}
        <section className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-xs text-slate-500">
          <p className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-brand-700" />
            تغطية قريبة من المدرجات الجزائرية والقارية — صورنا توضيحية محلية لا تتعدى على حقوق وكالات التصوير.
          </p>
          <Link href="/contact" className="font-bold text-brand-700 hover:underline">
            لديك خبر أو تصحيح؟ راسل غرفة الأخبار ←
          </Link>
        </section>
      </div>
    </div>
  );
}
