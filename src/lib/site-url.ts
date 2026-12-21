import { headers } from "next/headers";

/**
 * يحسب عنوان الموقع الكامل (canonical / RSS / Sitemap).
 * في الإنتاج يفضّل وضع NEXT_PUBLIC_SITE_URL في متغيرات البيئة.
 * في المعاينة يقرأ الرابط الحالي تلقائياً.
 */
export async function getSiteUrl(): Promise<string> {
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (envUrl && /^https?:\/\//.test(envUrl)) return envUrl.replace(/\/+$/, "");

  try {
    const h = await headers();
    const forwardedHost = h.get("x-forwarded-host");
    const host = (forwardedHost || h.get("host") || "localhost:3000").split(",")[0].trim();
    const proto = (h.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https")).split(",")[0].trim();
    return `${proto}://${host}`.replace(/\/+$/, "");
  } catch {
    return "http://localhost:3000";
  }
}
