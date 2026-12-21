import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // يسمح لرابط المعاينة الحية بتحميل ملفات التطوير دون تحذيرات Cross-origin
  allowedDevOrigins: ["*.e2b.app", ".e2b.app"],
  images: {
    // جميع الصور محلية داخل public/images لسرعة التحميل وضمان عدم حظرها
    unoptimized: true,
  },
};

export default nextConfig;
