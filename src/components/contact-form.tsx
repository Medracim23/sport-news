"use client";

import { useState, type FormEvent } from "react";
import { Send, MessageCircle, Mail } from "lucide-react";

export function ContactForm({ whatsappNumber, email }: { whatsappNumber: string; email: string }) {
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("استفسار إعلاني أو رعاية");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);

  const cleanPhone = whatsappNumber.replace(/[^0-9]/g, "");
  const realEmail = email && email !== "contact@example.com" ? email : "";

  const compose = () =>
    `مرحباً موقع «المدرج»،\nالاسم: ${name || "غير محدد"}\nالموضوع: ${topic}\n\n${body || ""}`;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!body.trim()) {
      setStatus("يرجى كتابة نص الرسالة أولاً.");
      return;
    }

    if (cleanPhone) {
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(compose())}`, "_blank", "noopener,noreferrer");
      setStatus("فتحنا لك محادثة واتساب جاهزة بالرسالة — اضغط «إرسال» داخل واتساب لإتمامها.");
    } else if (realEmail) {
      window.location.href = `mailto:${realEmail}?subject=${encodeURIComponent(topic)}&body=${encodeURIComponent(compose())}`;
      setStatus("فتحنا لك تطبيق البريد الإلكتروني بالرسالة المكتوبة لإرسالها.");
    } else {
      navigator.clipboard
        ?.writeText(compose())
        .then(() => {
          setCopied(true);
          setStatus("تم نسخ رسالتك إلى الحافظة! يمكنك الآن لصقها في منصتنا الرسمية أو مراسلتنا عبر القناة.");
        })
        .catch(() => {
          setStatus("يرجى نسخ النص أعلاه ومشاركته معنا.");
        });
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <h2 className="text-xl font-black text-slate-900">أرسل لنا رسالة مباشرة</h2>
      <p className="text-xs leading-6 text-slate-500">
        {cleanPhone || realEmail
          ? `املأ الحقول التالية واضغط إرسال، وسيتم تجهيز رسالتك تلقائياً في ${cleanPhone ? "واتساب لديك" : "تطبيق البريد الإلكتروني لديك"} لترسلها بنفسك من حسابك الخاص.`
          : "اكتب رسالتك هنا وانسخها بضغطة زر لمشاركتها معنا في قناتنا الرسمية (وسنضيف أزرار الواتساب والبريد المباشر فور استكمال إعدادات الموقع)."}
      </p>

      <div>
        <label htmlFor="c-name" className="block text-xs font-extrabold text-slate-700">
          اسمك الكريم
        </label>
        <input
          id="c-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="مثال: أمين"
          className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-brand-600"
        />
      </div>

      <div>
        <label htmlFor="c-topic" className="block text-xs font-extrabold text-slate-700">
          موضوع الرسالة
        </label>
        <select
          id="c-topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold outline-none focus:border-brand-600"
        >
          <option value="استفسار إعلاني أو رعاية">استفسار إعلاني أو رعاية</option>
          <option value="تصحيح معلومة أو خبر">تصحيح معلومة أو خبر</option>
          <option value="اقتراح خبر أو تغطية">اقتراح خبر أو تغطية</option>
          <option value="شراكة أو تعاون تحريري">شراكة أو تعاون</option>
        </select>
      </div>

      <div>
        <label htmlFor="c-body" className="block text-xs font-extrabold text-slate-700">
          نص الرسالة
        </label>
        <textarea
          id="c-body"
          rows={5}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="اكتب رسالتك بوضوح هنا..."
          className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm leading-7 outline-none focus:border-brand-600"
        />
      </div>

      {status && (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-xs font-bold leading-6 text-emerald-800">{status}</p>
      )}

      <button
        type="submit"
        className={`inline-flex w-full items-center justify-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-black text-white transition ${
          cleanPhone ? "bg-[#25D366] hover:opacity-95" : "bg-brand-900 hover:bg-brand-700"
        }`}
      >
        {cleanPhone ? (
          <>
            <MessageCircle className="h-5 w-5" />
            فتح الرسالة في واتساب
          </>
        ) : realEmail ? (
          <>
            <Mail className="h-5 w-5" />
            إرسال عبر البريد الإلكتروني
          </>
        ) : (
          <>
            {copied ? <MessageCircle className="h-5 w-5" /> : <Send className="h-5 w-5" />}
            نسخ نص الرسالة
          </>
        )}
      </button>
    </form>
  );
}
