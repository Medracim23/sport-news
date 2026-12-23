"use client";

import { useState } from "react";
import { MessageCircle, Copy, Check, Mail, Sparkles } from "lucide-react";
import { adPackages } from "@/config/monetization";

const paletteOptions = [
  { id: "emerald", label: "أخضر كروي", gradient: "from-emerald-900 to-brand-700", accent: "bg-amber-400 text-brand-950" },
  { id: "navy", label: "كحلي فاخر", gradient: "from-slate-900 to-sky-900", accent: "bg-sky-400 text-slate-950" },
  { id: "maroon", label: "عنابي رياضي", gradient: "from-rose-950 to-red-800", accent: "bg-yellow-300 text-red-950" },
];

export function AdPreviewBuilder({ whatsappNumber, email }: { whatsappNumber: string; email: string }) {
  const usableEmail = email && email !== "contact@example.com" ? email : "";
  const [businessName, setBusinessName] = useState("محل النجم للأدوات الرياضية");
  const [offerText, setOfferText] = useState("أحذية تورف أصلية بخصم خاص لزبائن «المدرج» — توصيل لباب الملعب!");
  const [packageId, setPackageId] = useState(adPackages[0].id);
  const [colorId, setColorId] = useState(paletteOptions[0].id);
  const [copied, setCopied] = useState(false);

  const cleanPhone = whatsappNumber.replace(/[^0-9]/g, "");
  const palette = paletteOptions.find((p) => p.id === colorId) || paletteOptions[0];
  const chosenPackage = adPackages.find((p) => p.id === packageId) || adPackages[0];

  const messageText = [
    "السلام عليكم فريق «المدرج» 👋",
    "أريد الاستفسار وحجز رعاية إعلانية:",
    `• النشاط التجاري: ${businessName || "محلي التجاري"}`,
    `• الباقة المطلوبة: ${chosenPackage.name} (${chosenPackage.price} — ${chosenPackage.period})`,
    `• العرض الذي أود الترويج له: ${offerText}`,
    "أرجو إرسال تفاصيل المساحات المتوفرة حالياً.",
  ].join("\n");

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // لا شيء
    }
  };

  return (
    <section id="try-banner" className="rounded-3xl border border-emerald-200 bg-gradient-to-b from-emerald-50/70 to-white p-6 shadow-sm sm:p-8">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-900 text-amber-300">
          <Sparkles className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-xl font-black text-slate-900 sm:text-2xl">جرّب بنفسك: كيف سيظهر إعلان محلك على «المدرج»؟</h2>
          <p className="mt-1 text-sm text-slate-600">
            اكتب اسم نشاطك التجاري والعرض الذي تريد إشهاره وسيتغير النموذج مباشرة أمامك، ثم أرسل طلبك بضغطة واحدة.
          </p>
        </div>
      </div>

      <div className="mt-7 grid gap-8 lg:grid-cols-12">
        {/* نموذج الإدخال */}
        <div className="space-y-4 lg:col-span-5">
          <div>
            <label htmlFor="biz-name" className="block text-xs font-extrabold text-slate-700">
              اسم المحل أو الشركة
            </label>
            <input
              id="biz-name"
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              maxLength={45}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-brand-600"
            />
          </div>
          <div>
            <label htmlFor="biz-offer" className="block text-xs font-extrabold text-slate-700">
              نص العرض أو الإعلان القصير
            </label>
            <textarea
              id="biz-offer"
              rows={3}
              value={offerText}
              onChange={(e) => setOfferText(e.target.value)}
              maxLength={120}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium leading-6 text-slate-800 outline-none focus:border-brand-600"
            />
          </div>
          <div>
            <label htmlFor="pkg" className="block text-xs font-extrabold text-slate-700">
              الباقة المرغوبة
            </label>
            <select
              id="pkg"
              value={packageId}
              onChange={(e) => setPackageId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-brand-600"
            >
              {adPackages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.price}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="text-xs font-extrabold text-slate-700">لون البانر</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {paletteOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColorId(opt.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                    colorId === opt.id ? "border-brand-700 bg-brand-50 text-brand-900" : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* المعاينة الحية */}
        <div className="lg:col-span-7">
          <p className="mb-3 text-xs font-bold text-slate-500">معاينة حقيقية لشكل البانر داخل صفحات المقالات:</p>
          <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
            <p className="mb-1.5 text-left text-[10px] font-bold text-slate-400">إعلان</p>
            <div className={`flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-l p-5 text-white shadow-md sm:flex-row sm:items-center ${palette.gradient}`}>
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/95 text-xl font-black text-brand-950 shadow-inner">
                  {(businessName.trim() || "إع")[0]}
                  {(businessName.trim().split(/\s+/)[1] || "")[0] || ""}
                </div>
                <div>
                  <p className="text-lg font-black leading-snug sm:text-xl">{businessName || "اسم محلك التجاري"}</p>
                  <p className="mt-1 line-clamp-2 text-xs leading-6 text-white/85 sm:text-sm">{offerText}</p>
                </div>
              </div>
              <span className={`shrink-0 self-start rounded-xl px-4 py-2 text-center text-xs font-black sm:self-center ${palette.accent}`}>
                اكتشف العرض الآن
              </span>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            {cleanPhone ? (
              <a
                href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-5 py-3.5 text-sm font-black text-white shadow-sm transition hover:opacity-95"
              >
                <MessageCircle className="h-5 w-5" />
                أرسل هذا الطلب لواتساب الإدارة
              </a>
            ) : null}

            {usableEmail && (
              <a
                href={`mailto:${usableEmail}?subject=${encodeURIComponent("طلب رعاية إعلانية: " + businessName)}&body=${encodeURIComponent(messageText)}`}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-black transition ${
                  cleanPhone
                    ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                    : "bg-brand-900 text-white hover:bg-brand-700"
                }`}
              >
                <Mail className="h-4 w-4" />
                إرسال الطلب بالبريد الإلكتروني
              </a>
            )}

            <button
              type="button"
              onClick={copyMessage}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              {copied ? "تم نسخ الرسالة" : "نسخ نص الطلب"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            هذا النموذج توضيحي لتصميم الإعلان فقط. يمكنك نسخ نص الطلب وإرساله عبر واتساب أو بريدك؛ وبعد التواصل نتفق على المقاس النهائي وكيفية وصول الزوار إلى متجرك.
          </p>
        </div>
      </div>
    </section>
  );
}
