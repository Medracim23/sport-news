import Link from "next/link";
import { Megaphone } from "lucide-react";
import sponsorsData from "@/data/sponsors.json";
import { siteConfig } from "@/config/site";
import { AdsenseUnit } from "./adsense-unit";

export interface SponsorItem {
  id: string;
  name: string;
  tagline?: string;
  link: string;
  image?: string;
  placement: "top" | "sidebar" | "inArticle" | "footer" | "any";
}

interface AdSlotProps {
  placement: "top" | "sidebar" | "inArticle" | "footer";
  slotId?: string; // رقم الوحدة الإعلانية من لوحة AdSense لاحقاً
  className?: string;
}

/**
 * منطق المساحة الإعلانية الذكي (3 أوضاع):
 * 1) إن وجد راعٍ محلي مدفوع في ملف src/data/sponsors.json -> يعرض إعلانه مع وسم «إعلان».
 * 2) وإلا إذا فعّلت معرّف Google AdSense بعد قبول موقعك -> يعرض إعلانات Google.
 * 3) وإلا (الوضع الحالي عند البداية) -> يعرض بنر أنيق «مساحة إعلانية متاحة» يشجع محلات مدينتك على الاتصال بك!
 */
export function AdSlot({ placement, slotId, className = "" }: AdSlotProps) {
  const sponsors = sponsorsData as SponsorItem[];
  const manual = sponsors.find((s) => s.placement === placement || s.placement === "any");

  if (manual) {
    const content = (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-emerald-100 bg-white p-4 text-center sm:flex-row sm:justify-between sm:px-6 sm:text-right">
        <div className="flex items-center gap-4">
          {manual.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={manual.image} alt={manual.name} className="h-14 w-14 rounded-xl object-contain" />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-brand-900 text-xl font-black text-white">
              {manual.name.slice(0, 2)}
            </div>
          )}
          <div>
            <p className="text-lg font-extrabold text-slate-900">{manual.name}</p>
            {manual.tagline && <p className="text-sm text-slate-600">{manual.tagline}</p>}
          </div>
        </div>
        <span className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-bold text-white">زيارة الموقع / العرض</span>
      </div>
    );

    return (
      <aside aria-label="مساحة إعلانية" className={className}>
        <p className="mb-1 text-left text-[11px] font-semibold text-slate-400">إعلان</p>
        {manual.link ? (
          <a href={manual.link} target="_blank" rel="sponsored noopener noreferrer" className="block transition hover:opacity-95">
            {content}
          </a>
        ) : (
          content
        )}
      </aside>
    );
  }

  const cleanClient = siteConfig.adsenseClientId.startsWith("ca-pub-") ? siteConfig.adsenseClientId : "";
  const slotNumber = slotId || siteConfig.adsenseSlots?.[placement] || "";

  // إذا كان لدينا رقم وحدة إعلانية يدوية نضع وحدتها في مكانها، وإن تركتها فارغة فالـ«إعلانات التلقائية» من AdSense تتكفل بتوزيع الإعلانات
  if (cleanClient && slotNumber.replace(/\D/g, "").length >= 8) {
    return (
      <aside aria-label="إعلانات" className={`my-4 ${className}`}>
        <p className="mb-1 text-left text-[11px] text-slate-400">إعلان</p>
        <AdsenseUnit clientId={cleanClient} slotId={slotNumber} />
      </aside>
    );
  }

  // البنر التسويقي الخاص بك (يعرض خدمتك لجلب أول راعٍ لك)
  const isSidebar = placement === "sidebar";

  return (
    <aside aria-label="مساحة للرعاة" className={className}>
      <Link
        href="/advertise"
        className={`group flex overflow-hidden rounded-2xl border-2 border-dashed border-emerald-300 bg-gradient-to-l from-emerald-50 via-white to-amber-50/60 transition hover:border-emerald-500 ${
          isSidebar ? "flex-col p-5 text-right" : "items-center justify-between gap-4 p-4 sm:p-5"
        }`}
      >
        <div className="flex items-start gap-3 sm:items-center">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-900 text-emerald-300">
            <Megaphone className="h-5 w-5" />
          </span>
          <div>
            <p className={`font-black text-brand-950 ${isSidebar ? "text-base leading-snug" : "text-base sm:text-lg"}`}>
              {isSidebar ? "مساحتك الإعلانية هنا" : "هل تملك محلاً أو نشاطاً رياضياً؟ اعرض إعلانك هنا!"}
            </p>
            <p className={`text-slate-600 ${isSidebar ? "mt-1 text-xs" : "mt-0.5 text-xs sm:text-sm"}`}>
              {isSidebar
                ? "رعايات شهرية مناسبة للمحلات والأكاديميات في مدينتك."
                : "باقات شهرية مرنة للمحلات الرياضية، الأكاديميات وملاعب الأحياء."}
            </p>
          </div>
        </div>
        <span className="mt-3 inline-flex shrink-0 self-start rounded-full bg-brand-900 px-4 py-1.5 text-xs font-bold text-white group-hover:bg-brand-700 sm:mt-0 sm:self-auto">
          احجز هذه المساحة ←
        </span>
      </Link>
    </aside>
  );
}
