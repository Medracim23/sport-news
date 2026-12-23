import type { Metadata } from "next";
import Link from "next/link";
import { Check, ShieldCheck, XCircle, TrendingUp, Eye, FileText, HeartHandshake, Store } from "lucide-react";
import { adPackages, allowedSponsorsExamples, refusedAdsList } from "@/config/monetization";
import { siteConfig } from "@/config/site";
import { AdPreviewBuilder } from "@/components/ad-preview-builder";

export const metadata: Metadata = {
  title: "أعلن معنا — باقات الرعاية والمساحات الإعلانية للمحلات الرياضية والأكاديميات",
  description:
    "اعلن لنشاطك الرياضي أمام عشاق الكرة في الجزائر. باقات رعاية شهرية مرنة تشمل بانرات ثابتة ومنشورات تعريفية بأسعار مناسبة للانطلاق.",
  alternates: { canonical: "/advertise/" },
};

export default function AdvertisePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* الهيدر */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-bl from-brand-950 via-brand-900 to-emerald-800 p-8 text-white sm:p-12">
        <span className="inline-block rounded-full bg-amber-400 px-4 py-1 text-xs font-black text-brand-950">
          شركاء «المدرج» — عروض الانطلاق الأولى
        </span>
        <h1 className="mt-4 max-w-3xl text-3xl font-black leading-snug sm:text-5xl sm:leading-[1.3]">
          وصّل إعلان نشاطك الرياضي لمن يهتم به فعلاً: عشّاق الكرة
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-8 text-emerald-50 sm:text-lg">
          بدل إضاعة الميزانية في إعلانات عشوائية، ضع علامتك التجارية في بيئة رياضية نقية يقرأ فيها المشجع خبار فريقه ومبارياته. نقدم رعايات شهرية واضحة بلا مفاجآت ولا أرقام مضخمة.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <a
            href="#packages"
            className="rounded-2xl bg-amber-400 px-6 py-3 text-sm font-black text-brand-950 transition hover:bg-amber-300"
          >
            تصفح الباقات والأسعار
          </a>
          <a
            href="#try-banner"
            className="rounded-2xl bg-white/10 px-6 py-3 text-sm font-black text-white ring-1 ring-white/25 transition hover:bg-white/20"
          >
            جرّب شكل إعلانك الآن
          </a>
        </div>
      </section>

      {/* لماذا الإعلان معنا */}
      <section className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: Eye, title: "ظهور ثابت يومياً", text: "إعلانك يبقى مرئياً في قسم محدد طوال الشهر، لا يختفي بعد ساعتين مثل منشورات فيسبوك." },
          { icon: FileText, title: "مقال تعريفي يبقى للأبد", text: "نكتب صفحة تعريفية بحثية واضحة عن نشاطك تظهر في Google وتبقى رصيداً دائماً لك." },
          { icon: TrendingUp, title: "جمهور له نية حقيقية", text: "القارئ هنا يبحث عن الأحذية، الملاعب، التدريب أو مباريات أنديته — أي عملاؤك الطبيعيون." },
          { icon: HeartHandshake, title: "علاقة مباشرة بلا وسطاء", text: "تتعامل مع إدارة الموقع مباشرة وتحصل على تصميم يُصاغ خصيصاً لاحتياجات نشاطك." },
        ].map((item, i) => (
          <div key={i} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <item.icon className="h-8 w-8 text-emerald-600" />
            <h3 className="mt-4 text-lg font-black text-slate-900">{item.title}</h3>
            <p className="mt-2 text-sm leading-7 text-slate-600">{item.text}</p>
          </div>
        ))}
      </section>

      {/* الباقات */}
      <section id="packages" className="mt-14 scroll-mt-24">
        <div className="mb-8 text-center">
          <h2 className="text-2xl font-black text-slate-900 sm:text-3xl">باقات الرعاية الشهرية</h2>
          <p className="mt-2 text-sm leading-7 text-slate-600">
            أسعار انطلاق تفضيلية لأوائل شركائنا في مدينتنا وعبر الوطن — اختر ما يناسب حجم نشاطك.
          </p>
        </div>

        <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-2">
          {adPackages.map((pkg) => (
            <div
              key={pkg.id}
              className={`relative flex flex-col rounded-3xl p-7 sm:p-8 ${
                pkg.highlighted
                  ? "bg-gradient-to-b from-brand-950 to-brand-900 text-white shadow-xl ring-4 ring-emerald-300/60"
                  : "border border-slate-200 bg-white text-slate-900 shadow-sm"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xl font-black sm:text-2xl">{pkg.name}</h3>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black ${
                    pkg.highlighted ? "bg-amber-400 text-brand-950" : "bg-emerald-50 text-emerald-800"
                  }`}
                >
                  {pkg.badge}
                </span>
              </div>
              <p className={`mt-3 text-sm leading-7 ${pkg.highlighted ? "text-emerald-100" : "text-slate-500"}`}>{pkg.tagline}</p>

              <div className="mt-6 border-y py-5 border-current/10">
                <p className="text-3xl font-black tabular-nums sm:text-4xl">{pkg.price}</p>
                <p className={`mt-1 text-xs font-bold ${pkg.highlighted ? "text-emerald-200" : "text-slate-500"}`}>{pkg.period} • دفع مسبق واضح</p>
              </div>

              <ul className="mt-6 space-y-3.5">
                {pkg.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-3 text-sm leading-7">
                    <span className={`mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${pkg.highlighted ? "bg-emerald-500 text-white" : "bg-emerald-100 text-emerald-700"}`}>
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <a
                href="#try-banner"
                className={`mt-8 block rounded-2xl px-6 py-3.5 text-center text-sm font-black transition ${
                  pkg.highlighted ? "bg-amber-400 text-brand-950 hover:bg-amber-300" : "bg-brand-900 text-white hover:bg-brand-700"
                }`}
              >
                {pkg.cta}
              </a>
            </div>
          ))}
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">
          * الأسعار استرشادية وتتفاوض حسب المشاهدات الفعلية والمحتوى ومدة الحملة، وليست وعداً بعائد معين. تواصل معنا لعروض الأشهر أو تخصيص رعاية مناسبة لنشاطك.
        </p>
      </section>

      {/* الأداة التفاعلية */}
      <div className="mt-14 scroll-mt-24">
        <AdPreviewBuilder whatsappNumber={siteConfig.whatsappNumber} email={siteConfig.email} />
      </div>

      {/* أين يظهر إعلانك */}
      <section className="mt-14 grid gap-8 lg:grid-cols-2">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <Store className="h-6 w-6 text-brand-700" />
            أنشطة نرحب بالتعاون معها
          </h2>
          <div className="mt-5 flex flex-wrap gap-2.5">
            {allowedSponsorsExamples.map((item) => (
              <span key={item} className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900">
                {item}
              </span>
            ))}
          </div>
          <p className="mt-5 text-xs leading-6 text-slate-500">
            لسنا محصورين بهذه القائمة فقط؛ طالما أن نشاطك قانوني وذو صلة أو قيمة لجمهور الشباب والعائلات المشجعة، نسعد بالتواصل معك.
          </p>
        </div>

        <div className="rounded-3xl border border-red-100 bg-red-50/40 p-6 sm:p-8">
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <ShieldCheck className="h-6 w-6 text-red-600" />
            معايير الأخلاق الإعلانية: ما لا نقبله مهما كانت الميزانية
          </h2>
          <ul className="mt-4 space-y-3">
            {refusedAdsList.map((rule) => (
              <li key={rule} className="flex items-start gap-2.5 text-xs leading-6 text-slate-700 sm:text-sm">
                <XCircle className="mt-1 h-4 w-4 shrink-0 text-red-500" />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs font-bold text-emerald-800">
            ✓ كل مقال مدفوع يُنشر مع وسم «إعلان» أو «محتوى إشهاري» واضح في أعلاه — شفافية كاملة مع قرائنا.
          </p>
        </div>
      </section>

      {/* كيف نبدأ خطوات */}
      <section className="mt-14 rounded-3xl bg-slate-900 p-6 text-white sm:p-10">
        <h2 className="text-2xl font-black">كيف نبدأ خلال 24 ساعة فقط؟</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { n: "1", t: "تواصل سريع", d: "أرسل لنا اسم نشاطك وما تريد الترويج له عبر نموذج «جرّب بنفسك» أعلاه أو البريد." },
            { n: "2", t: "اتفاق بسيط وواضح", d: "نؤكد لك المساحة والمكان والمدة والسعر النهائي في ورقة اتفاق بسيطة دون غرامات خفية." },
            { n: "3", t: "نصمم وننشر إعلانك", d: "تزوّدنا بشعارك أو نصمم البانر لك، وبعد تفعيل الدفع الشهري ننشر الحملة خلال 24 ساعة." },
            { n: "4", t: "متابعة شهرية", d: "نرسل لك روابط ظهور إعلانك وبعد انتهاء الشهر نعطيك أرقام الزيارات الفعلية على صفحاتك." },
          ].map((s) => (
            <div key={s.n} className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-base font-black text-brand-950">{s.n}</span>
              <h3 className="mt-3 text-base font-black">{s.t}</h3>
              <p className="mt-2 text-xs leading-6 text-slate-300">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* أسئلة شائعة */}
      <section className="mx-auto mt-14 max-w-4xl">
        <h2 className="mb-6 text-center text-2xl font-black text-slate-900">أسئلة يتكرر طرحها من المعلنين</h2>
        <div className="space-y-3">
          {[
            {
              q: "هل المقال الإشهاري يظهر للقراء كأنه رأي إعلاني مدفوع أم خبر تحريري عادي؟",
              a: "نحرص على الفصل الواضح بين التحرير والإعلان. كل مقال تدفعه جهة تجارية يُكتب بأسلوب تعريفي محترم يوضح نشاطكم، ويُوضع في مقدمته شريط واضح بعنوان «إشهار / إعلان مدفوع» ولا نخفيه داخل الأخبار.",
            },
            {
              q: "كيف أستطيع تتبع أن الإعلان وضع فعلاً خلال الشهر المدفوع؟",
              a: "في يوم انطلاق الحملة نرسل لك رابط المقال التعريفي + لقطة شاشة للبانر داخل الصفحات التي اتفقنا عليها. وتظل الوحدة مرئية طوال فترة الـ30 يوماً المتفق عليها.",
            },
            {
              q: "هل يمكنني الاشتراك لمدة أسبوع واحد فقط لتجربة الحملة؟",
              a: "نعم، في فترة الانطلاق يمكننا الاتفاق على حملة تجريبية قصيرة (أسبوع أو أسبوعين) لتجربة النتائج قبل الترقية لباقة شهرية كاملة.",
            },
            {
              q: "هل لدي عروض خاصة لشركات الملاعب نفسها (رعاية بطولة هواة)؟",
              a: "بالتأكيد! يمكن أن تكون راعياً لملف «الأكاديميات والهواة» أو راعياً لجدول مباريات أسبوعي خاص بمنطقتك، ونرحب بأفكار الرعاية المشتركة الميدانية.",
            },
          ].map((faq) => (
            <details key={faq.q} className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <summary className="cursor-pointer list-none text-sm font-extrabold text-slate-900 sm:text-base">
                {faq.q}
              </summary>
              <p className="mt-3 text-sm leading-8 text-slate-600">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="mt-10 text-center text-xs text-slate-500">
        بخصوص العقود والفواتير والتعاونات طويلة المدى، يرجى مراسلتنا عبر{" "}
        <Link href="/contact" className="font-bold text-brand-700 hover:underline">
          صفحة اتصل بنا
        </Link>
        .
      </div>
    </div>
  );
}
