import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center">
      <Compass className="mx-auto h-16 w-16 text-emerald-600" />
      <p className="mt-4 text-5xl font-black text-brand-900">404</p>
      <h1 className="mt-2 text-2xl font-black text-slate-900">هذه الصفحة ليست موجودة خارج الملعب!</h1>
      <p className="mt-3 text-sm leading-7 text-slate-600">
        ربما تم تغيير رابط المقال أو نقله إلى قسم آخر. يمكنك العودة للصفحة الرئيسية أو تصفح جدول المباريات والترتيب.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link href="/" className="rounded-2xl bg-brand-900 px-6 py-3 text-sm font-black text-white hover:bg-brand-700">
          العودة للرئيسية
        </Link>
        <Link href="/matches" className="rounded-2xl bg-white px-6 py-3 text-sm font-black text-brand-900 ring-1 ring-slate-200 hover:bg-slate-50">
          جدول المباريات
        </Link>
      </div>
    </div>
  );
}
