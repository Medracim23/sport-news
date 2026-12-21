import affiliatesRaw from "@/data/affiliates.json";

interface AffiliateItem {
  id: string;
  title: string;
  store: string;
  price?: string;
  url: string;
  note?: string;
}

/**
 * صندوق التسويق بالعمولة (Affiliate Box).
 * لا يظهر نهائياً على الموقع إلا عندما تضيف أنت منتجات وروابط متاجر حقيقية في ملف src/data/affiliates.json
 * حتى لا يظهر للزوار أي رابط مكسور أو وهمي!
 */
export function AffiliateBox() {
  const items = affiliatesRaw as AffiliateItem[];
  if (!items.length) return null;

  return (
    <section className="my-10 rounded-3xl border border-amber-200 bg-gradient-to-b from-amber-50/60 to-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl font-black text-slate-900">مقترحات معدات لك من متاجر مختارة</h3>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">روابط إحالة / أفيلييت</span>
      </div>
      <p className="mt-2 text-xs leading-6 text-slate-600">
        ملاحظة شفافية: بعض الروابط أدناه روابط عمولة؛ إذا اشتريت منها قد نحصل على عمولة بسيطة من المتجر دون أي زيادة على السعر الذي تدفعه.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {items.map((item) => (
          <div key={item.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <p className="text-xs font-bold text-emerald-700">{item.store}</p>
              <h4 className="mt-1 text-base font-extrabold text-slate-900">{item.title}</h4>
              {item.note && <p className="mt-2 text-xs leading-6 text-slate-600">{item.note}</p>}
            </div>
            <div className="mt-4 flex items-center justify-between">
              {item.price ? <span className="text-sm font-black text-slate-800">{item.price}</span> : <span />}
              <a
                href={item.url}
                target="_blank"
                rel="sponsored nofollow noopener noreferrer"
                className="rounded-xl bg-brand-900 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700"
              >
                عرض المنتج في المتجر ↗
              </a>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
