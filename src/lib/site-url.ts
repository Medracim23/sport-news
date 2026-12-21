/**
 * يحسب عنوان الموقع الكامل (canonical / RSS / Sitemap) وقت بناء الصفحات الثابتة.
 * الترتيب المعتمد (أول ما يجده يستعمله):
 * 1) NEXT_PUBLIC_SITE_URL — تضعه أنت في إعدادات الاستضافة بقيمة رابطك الرسمي (مثلاً https://almudraj.com أو https://almudraj.pages.dev).
 * 2) CF_PAGES_URL — يضيفه Cloudflare Pages تلقائياً أثناء البناء لأول رابط ينشر به موقعك!
 * 3) http://localhost:3000 — للتجربة المحلية فقط.
 */
export function getSiteBaseUrl(): string {
  const candidates = [process.env.NEXT_PUBLIC_SITE_URL, process.env.CF_PAGES_URL];
  for (const raw of candidates) {
    const value = raw?.trim();
    if (value && /^https?:\/\//i.test(value)) {
      return value.replace(/\/+$/, "");
    }
  }
  return "http://localhost:3000";
}

export async function getSiteUrl(): Promise<string> {
  return getSiteBaseUrl();
}
