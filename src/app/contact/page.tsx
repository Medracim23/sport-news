import type { Metadata } from "next";
import Link from "next/link";
import { Mail, MessageSquare, BookOpen, Flag } from "lucide-react";
import { siteConfig } from "@/config/site";
import { ContactForm } from "@/components/contact-form";

export const metadata: Metadata = {
  title: "اتصل بنا — مراسلة غرفة الأخبار",
  description: "تواصل مع فريق تحرير المدرج بخصوص الأخبار، التصحيحات، الشراكات أو الإعلان في الموقع.",
  alternates: { canonical: "/contact/" },
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="rounded-3xl bg-brand-950 p-8 text-white sm:p-12">
        <h1 className="text-3xl font-black sm:text-4xl">اتصل بنا</h1>
        <p className="mt-3 max-w-2xl text-sm leading-8 text-emerald-100 sm:text-base">
          هل لديك معلومة خبرية موثقة عن فريقك المحلي، ملاحظة حول خبر نشرناه، أو ترغب في التعاون إعلانياً معنا؟ نسمعك باهتمام.
        </p>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-3">
              <Flag className="h-5 w-5 text-emerald-700" />
              <h3 className="font-black text-slate-900">التصحيحات الإخبارية</h3>
            </div>
            <p className="mt-2 text-sm leading-7 text-slate-600">
              الصحة الإخبارية أولويتنا الأولى. إذا لاحظت خطأً في اسم لاعب، نتيجة أو رقم، أرسل لنا رابط المقال مع التصحيح الصحيح والمصدر الرسمي وسنراجعه بأسرع وقت.
            </p>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-3">
              <MessageSquare className="h-5 w-5 text-emerald-700" />
              <h3 className="font-black text-slate-900">المعلنون وأصحاب الأعمال</h3>
            </div>
            <p className="mt-2 text-sm leading-7 text-slate-600">
              للاستفسار عن باقات الرعاية والأسعار ووضع إعلانك مباشرة أمامك:
            </p>
            <Link
              href="/advertise"
              className="mt-3 inline-block rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-brand-950 hover:bg-amber-300"
            >
              انتقل إلى صفحة أعلن معنا ←
            </Link>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-3">
              <Mail className="h-5 w-5 text-emerald-700" />
              <h3 className="font-black text-slate-900">المراسلة المباشرة</h3>
            </div>
            {siteConfig.email && siteConfig.email !== "contact@example.com" ? (
              <p className="mt-2 text-sm text-slate-600">
                البريد الإلكتروني:{" "}
                <a href={`mailto:${siteConfig.email}`} dir="ltr" className="font-bold text-brand-700 hover:underline">
                  {siteConfig.email}
                </a>
              </p>
            ) : (
              <p className="mt-2 text-sm leading-6 text-slate-500">
                يُفضّل استخدام نموذج الرسالة في هذه الصفحة — يقوم بتجهيز رسالتك بشكل مرتب ويسهّل علينا الرد السريع عليك.
              </p>
            )}
          </div>

          <div className="rounded-3xl bg-emerald-50 p-5 text-xs leading-6 text-emerald-900">
            <p className="flex items-center gap-1.5 font-black">
              <BookOpen className="h-4 w-4" /> ملاحظة حول حماية بياناتك
            </p>
            <p className="mt-1">
              هذا الموقع لا يخزن رسائلك على خوادم خاصة به؛ أنت ترسل الرسالة بنفسك عبر تطبيقك البريدي أو واتساب فقط بعد مراجعتها.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7">
          <ContactForm whatsappNumber={siteConfig.whatsappNumber} email={siteConfig.email} />
        </div>
      </div>
    </div>
  );
}
