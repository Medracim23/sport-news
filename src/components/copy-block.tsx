"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

export function CopyBlock({ text, buttonLabel = "نسخ القالب الجاهز", dark = false }: { text: string; buttonLabel?: string; dark?: boolean }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // احتياط عند عدم توفر Clipboard API
    }
  };

  return (
    <div className="relative">
      <pre
        dir="ltr"
        className={`max-h-96 overflow-auto rounded-2xl border p-4 font-mono text-xs leading-6 ${
          dark ? "border-slate-700 bg-slate-900 text-emerald-100" : "border-slate-200 bg-slate-50 text-slate-800"
        }`}
      >
        <code>{text}</code>
      </pre>
      <button
        type="button"
        onClick={handleCopy}
        className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand-900 px-4 py-2.5 text-xs font-black text-white transition hover:bg-brand-700"
      >
        {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
        {copied ? "تم النسخ! الصقه الآن في الملف" : buttonLabel}
      </button>
    </div>
  );
}
