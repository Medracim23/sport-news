"use client";

import { useState } from "react";
import { Share2, Copy, Check } from "lucide-react";

function whatsappIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <path d="M20.52 3.48A11.85 11.85 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.33-1.66a11.86 11.86 0 0 0 5.66 1.44h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.16-3.43-8.41ZM12.06 21.77h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.75.98 1-3.66-.24-.37a9.86 9.86 0 0 1-1.51-5.25c0-5.45 4.43-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.98c0 5.45-4.44 9.89-9.87 9.89Zm5.42-7.4c-.3-.15-1.76-.87-2.03-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.87 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.19 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.41-.08-.13-.28-.2-.58-.35Z" />
    </svg>
  );
}

function telegramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <path d="M23.91 3.79 20.3 20.84c-.25 1.09-.91 1.36-1.85.85l-5.12-3.77-2.47 2.38c-.27.27-.5.5-1.02.5l.36-5.19L20.43 6.5c.41-.36-.09-.56-.63-.2L7.62 13.64l-5.01-1.57c-1.09-.34-1.11-1.09.23-1.61L22.6 1.88c.91-.33 1.7.22 1.31 1.91Z" />
    </svg>
  );
}

export function ShareButtons({ title, slug }: { title: string; slug: string }) {
  const [copied, setCopied] = useState(false);

  const getUrl = () => `${window.location.origin}/news/${slug}`;

  const handleShare = () => {
    const url = getUrl();
    if (navigator.share) {
      navigator.share({ title, text: title, url }).catch(() => {});
    } else {
      copyLink();
    }
  };

  const openPopup = (href: string) => {
    window.open(href, "_blank", "noopener,noreferrer");
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(getUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // احتياط عند عدم دعم النسخ
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
      <p className="mb-3 flex items-center gap-2 text-sm font-extrabold text-slate-800">
        <Share2 className="h-4 w-4 text-emerald-600" />
        شارك المقال مع أصدقائك أو انشره في قناتك
      </p>
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => openPopup(`https://wa.me/?text=${encodeURIComponent(title + "\n" + getUrl())}`)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] px-3.5 py-2 text-xs font-bold text-white transition hover:opacity-90"
        >
          {whatsappIcon()}
          واتساب
        </button>
        <button
          type="button"
          onClick={() => openPopup(`https://t.me/share/url?url=${encodeURIComponent(getUrl())}&text=${encodeURIComponent(title)}`)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-sky-600"
        >
          {telegramIcon()}
          تيليجرام
        </button>
        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-brand-700"
        >
          <Share2 className="h-3.5 w-3.5" />
          مشاركة سريعة
        </button>
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "تم نسخ الرابط!" : "نسخ الرابط"}
        </button>
      </div>
    </div>
  );
}
