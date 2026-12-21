import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, MapPin, Trophy, Clock, ExternalLink, AlertCircle, Flame } from "lucide-react";
import matchesData from "@/data/matches.json";
import { AdSlot } from "@/components/ad-slot";

export const metadata: Metadata = {
  title: "مواعيد المباريات وجدول ترتيب الرابطة الجزائرية الأولى",
  description:
    "جدول مباريات الرابطة الجزائرية المحترفة الأولى المؤجلة والقادمة، توقيت مباريات اليوم، وترتيب الأندية الـ16 محدث.",
  alternates: { canonical: "/matches/" },
};

export default function MatchesPage() {
  const { standings, fixtures, results, cafChampionsLeague } = matchesData;
  const topMatch = fixtures.find((f) => f.highlight) || fixtures[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="rounded-3xl bg-brand-950 p-6 text-white sm:p-10">
        <nav className="mb-3 text-xs font-semibold text-emerald-100/80">
          <Link href="/" className="hover:text-white">
            الرئيسية
          </Link>{" "}
          / <span className="text-amber-300">المواعيد والترتيب</span>
        </nav>
        <h1 className="text-3xl font-black sm:text-4xl">المواعيد والترتيب</h1>
        <p className="mt-2 text-sm font-bold text-emerald-200">
          {matchesData.leagueName} — الموسم {matchesData.season}
        </p>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-300">
          تابع برمجة المباريات المؤجلة القادمة وأهم القمم، وآخر النتائج المسجلة، وترتيب الأندية الـ16 مع آخر تحديث بتاريخ{" "}
          <strong className="text-white">{matchesData.updatedLabel}</strong>.
        </p>
      </div>

      {/* بطاقة القمة القادمة */}
      {topMatch && (
        <section className="mt-8 overflow-hidden rounded-3xl border-2 border-emerald-200 bg-gradient-to-l from-emerald-50 to-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white">
              <Flame className="h-3.5 w-3.5" />
              مباراة القمة القادمة
            </span>
            <span className="text-xs font-bold text-emerald-800">{topMatch.competition}</span>
          </div>
          <div className="mt-6 grid items-center gap-6 text-center sm:grid-cols-3">
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <p className="text-xl font-black text-brand-950 sm:text-2xl">{topMatch.home}</p>
              <p className="mt-1 text-xs text-slate-500">صاحب الأرض</p>
            </div>
            <div className="text-center">
              <p className="text-3xl font-black text-emerald-700 tabular-nums">{topMatch.time}</p>
              <p className="mt-1 text-xs font-bold text-slate-500">توقيت الجزائر</p>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <p className="text-xl font-black text-brand-950 sm:text-2xl">{topMatch.away}</p>
              <p className="mt-1 text-xs text-slate-500">الضيف</p>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-emerald-100 pt-4 text-xs font-bold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 text-brand-700" />
              {topMatch.dateLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-brand-700" />
              {topMatch.venue}
            </span>
          </div>
          <div className="mt-4 text-center">
            <Link href="/news/crb-jsk-dec22-preview" className="text-xs font-extrabold text-brand-700 hover:underline sm:text-sm">
              اقرأ معاينتنا الكاملة للقمة (القنوات الناقلة، المعنويات والغيابات) ←
            </Link>
          </div>
        </section>
      )}

      <div className="mt-8">
        <AdSlot placement="top" />
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* جدول الترتيب الكامل */}
        <section className="lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xl font-black text-slate-900 sm:text-2xl">
              <Trophy className="h-6 w-6 text-amber-500" />
              جدول الترتيب العام
            </h2>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">16 نادياً</span>
          </div>

          <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[560px] text-right text-sm tabular-nums">
              <thead>
                <tr className="bg-brand-950 text-xs text-emerald-50">
                  <th className="px-3 py-3.5 font-bold">#</th>
                  <th className="px-3 py-3.5 font-bold">الفريق</th>
                  <th className="px-2 py-3.5 text-center font-bold" title="لعب">ل</th>
                  <th className="px-2 py-3.5 text-center font-bold" title="فاز">ف</th>
                  <th className="px-2 py-3.5 text-center font-bold" title="تعادل">ت</th>
                  <th className="px-2 py-3.5 text-center font-bold" title="خسر">خ</th>
                  <th className="hidden px-2 py-3.5 text-center font-bold sm:table-cell" title="الأهداف التي سجلها">له</th>
                  <th className="hidden px-2 py-3.5 text-center font-bold sm:table-cell" title="الأهداف التي استقبلها">عليه</th>
                  <th className="px-2 py-3.5 text-center font-bold" title="فارق الأهداف">+/-</th>
                  <th className="px-3 py-3.5 text-center font-black">نقاط</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((r) => (
                  <tr
                    key={r.team}
                    className={`border-b border-slate-100 last:border-none ${
                      r.pos === 1 ? "bg-emerald-50/80 font-bold" : r.pos % 2 === 0 ? "bg-slate-50/40" : "bg-white"
                    }`}
                  >
                    <td className="px-3 py-3 font-bold text-slate-500">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-black ${
                          r.pos === 1 ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {r.pos}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-bold text-slate-900">{r.team}</td>
                    <td className="px-2 py-3 text-center text-slate-600">{r.played}</td>
                    <td className="px-2 py-3 text-center text-slate-600">{r.won}</td>
                    <td className="px-2 py-3 text-center text-slate-600">{r.drawn}</td>
                    <td className="px-2 py-3 text-center text-slate-600">{r.lost}</td>
                    <td className="hidden px-2 py-3 text-center text-slate-600 sm:table-cell">{r.gf}</td>
                    <td className="hidden px-2 py-3 text-center text-slate-600 sm:table-cell">{r.ga}</td>
                    <td className="px-2 py-3 text-center font-bold text-slate-700">
                      {r.gd > 0 ? `+${r.gd}` : r.gd}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="inline-block min-w-8 rounded-lg bg-brand-900 px-2 py-1 text-xs font-black text-white">
                        {r.points}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            ل = لعب، ف = فاز، ت = تعادل، خ = خسر. الجدول يوضح الترتيب في تاريخ التحديث ولا يعكس مباريات لم تُلعب بعد.
          </p>
        </section>

        {/* المواعيد القادمة */}
        <section className="lg:col-span-5">
          <h2 className="mb-4 flex items-center gap-2 text-xl font-black text-slate-900">
            <CalendarDays className="h-6 w-6 text-emerald-600" />
            المباريات القادمة والمؤجلة
          </h2>
          <div className="space-y-3">
            {fixtures.map((m, i) => (
              <div
                key={i}
                className={`rounded-2xl border bg-white p-4 shadow-sm ${
                  m.highlight ? "border-emerald-300 ring-1 ring-emerald-100" : "border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                  <span className="text-brand-700">{m.competition}</span>
                  <span>{m.dateLabel}</span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="flex-1 text-right text-sm font-extrabold text-slate-900 sm:text-base">{m.home}</p>
                  <div className="shrink-0 rounded-xl bg-slate-100 px-3 py-1.5 text-center tabular-nums">
                    <p className="text-xs font-black text-brand-900">{m.time || "لاحقاً"}</p>
                  </div>
                  <p className="flex-1 text-left text-sm font-extrabold text-slate-900 sm:text-base">{m.away}</p>
                </div>
                <p className="mt-2 flex items-center gap-1 border-t border-slate-50 pt-2 text-[11px] text-slate-500">
                  <MapPin className="h-3 w-3 shrink-0" />
                  {m.venue}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* آخر النتائج */}
      <section className="mt-14">
        <h2 className="mb-5 text-xl font-black text-slate-900 sm:text-2xl">آخر نتائج الرابطة الأولى المؤكدة</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((r, i) => (
            <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between text-[11px] font-bold text-slate-400">
                <span>{r.competition}</span>
                <span>{r.dateLabel}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm font-extrabold text-slate-800">
                <span className="w-2/5 text-right">{r.home}</span>
                <div className="flex items-center gap-2 rounded-xl bg-brand-950 px-3.5 py-1.5 text-base font-black text-white tabular-nums">
                  <span>{r.homeScore}</span>
                  <span className="text-slate-500">-</span>
                  <span>{r.awayScore}</span>
                </div>
                <span className="w-2/5 text-left">{r.away}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* مجموعة الأبطال */}
      <section className="mt-14 grid gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-amber-200 bg-gradient-to-b from-amber-50/70 to-white p-6 lg:col-span-7">
          <h2 className="flex items-center gap-2 text-lg font-black text-slate-900 sm:text-xl">
            <Trophy className="h-5 w-5 text-amber-600" />
            رابطة أبطال أفريقيا — {cafChampionsLeague.groupTitle}
          </h2>
          <p className="mt-1 text-xs font-semibold text-amber-800">{cafChampionsLeague.lastMatchday}</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-right text-sm tabular-nums">
              <thead>
                <tr className="border-b-2 border-amber-200 text-xs text-slate-600">
                  <th className="py-2">#</th>
                  <th className="py-2">النادي</th>
                  <th className="py-2 text-center">لعب</th>
                  <th className="py-2 text-center">نقاط</th>
                </tr>
              </thead>
              <tbody>
                {cafChampionsLeague.standings.map((r) => (
                  <tr key={r.team} className={`border-b border-amber-100 last:border-none ${r.team.includes("مولودية") ? "font-black text-emerald-800" : ""}`}>
                    <td className="py-2.5">{r.pos}</td>
                    <td className="py-2.5 font-bold">{r.team}</td>
                    <td className="py-2.5 text-center">{r.played}</td>
                    <td className="py-2.5 text-center font-black">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Link href="/news/mca-wins-in-rades-cafcl" className="mt-4 inline-block text-xs font-extrabold text-brand-700 hover:underline">
            اقرأ تقرير فوز مولودية الجزائر في رادس ←
          </Link>
        </div>

        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
              <AlertCircle className="h-5 w-5 text-amber-500" />
              تنبيهات مهمة حول المواعيد والبث
            </h3>
            <p className="mt-2 text-xs leading-6 text-slate-600">{matchesData.note}</p>
            <p className="mt-2 flex items-start gap-1 text-xs leading-6 text-slate-600">
              <Clock className="mt-1 h-3.5 w-3.5 shrink-0" />
              الموقع لا يستضيف أي بث مباشر ولا يعيد توزيع روابط قنوات مقرصنة. للمشاهدة استخدم فقط القنوات الرسمية الناقلة المعلن عنها.
            </p>
            <div className="mt-4 flex flex-col gap-1.5 text-xs font-bold">
              <a
                href={matchesData.fixturesSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-brand-700 hover:underline"
              >
                <ExternalLink className="h-3 w-3" /> مصدر برمجة المباريات المؤجلة (تعلن عنها الرابطة)
              </a>
              <a
                href={matchesData.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-brand-700 hover:underline"
              >
                <ExternalLink className="h-3 w-3" /> مصدر جدول الترتيب والنتائج
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* كيفية تحديث الجدول بسهولة */}
      <section className="mt-12 rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/40 p-4 text-center text-xs leading-6 text-emerald-900">
        هذه البيانات قابلة للتحديث في دقيقة واحدة — حتى تبقى أخبارك ومواعيدك دقيقة دائماً حدّث رقم النقاط والمواعيد كل أسبوع.
      </section>
    </div>
  );
}
