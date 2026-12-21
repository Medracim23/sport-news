"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";

const STORAGE_KEY = "almudraj-cookie-preference";

export function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) setVisible(true);
    } catch {
      // تجاهل إن كان التخزين المحلي محظوراً في المتصفح
    }
  }, []);

  const saveChoice = (value: string) => {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // لا شيء
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="تنبيه ملفات تعريف الارتباط"
      className="fixed bottom-3 left-3 right-3 z-50 mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:bottom-5 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <Cookie className="mt-0.5 hidden h-6 w-6 shrink-0 text-amber-500 sm:block" />
        <div className="flex-1">
          <p className="text-sm font-extrabold text-slate-900">نستخدم ملفات تعريف الارتباط لتحسين تجربتك</p>
          <p className="mt-1 text-xs leading-6 text-slate-600">
            نستخدم ملفات الارتباط لحفظ تفضيلاتك وقياس أداء الموقع، وقد تستخدم خدمات الإعلانات مثل Google ملفات ارتباط لعرض إعلانات مناسبة. لمعرفة المزيد راجع{" "}
            <Link href="/privacy" className="font-bold text-brand-700 underline">
              سياسة الخصوصية
            </Link>
            .
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => saveChoice("accepted")}
              className="rounded-xl bg-brand-900 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700"
            >
              أقبل جميع الملفات
            </button>
            <button
              type="button"
              onClick={() => saveChoice("essential-only")}
              className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              الضرورية فقط
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
