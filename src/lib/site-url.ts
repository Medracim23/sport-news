/**
 * يحسب عنوان الموقع الكامل (canonical / RSS / Sitemap) وقت بناء الصفحات الثابتة.
 * الترتيب المعتمد (أول ما يجده يستعمله):
 * 1) NEXT_PUBLIC_SITE_URL — إذا وُضع صراحة في متغيرات البيئة (يُستعمل عند ربط نطاق خاص مثل https://almudraj.com مستقبلاً).
 * 2) في وضع التطوير المحلي (npm run dev) يستعمل http://localhost:3000.
 * 3) رابط الموقع الرسمي الثابت على Cloudflare Pages: https://almudraj.pages.dev
 */
export function getSiteBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, "");
  }
  if (process.env.NODE_ENV === "development") {
    return "http://localhost:3000";
  }
  return "https://almudraj.pages.dev";
}

export async function getSiteUrl(): Promise<string> {
  return getSiteBaseUrl();
}
