import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // التصدير كملفات ثابتة HTML سريعة (Static Export):
  // يجعل استضافة الموقع مجانية تماماً على Cloudflare Pages بلا استهلاك سيرفر، وتُحسب زيارات الملفات الثابتة غير محدودة!
  output: "export",
  trailingSlash: true,
  // يسمح لرابط المعاينة الحية بتحميل ملفات التطوير دون تحذيرات Cross-origin
  allowedDevOrigins: ["*.e2b.app", ".e2b.app"],
  images: {
    // جميع الصور محلية داخل public/images لسرعة التحميل وضمان عدم حظرها
    unoptimized: true,
  },
};

export default nextConfig;
