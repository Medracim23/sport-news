#!/usr/bin/env node
/**
 * مساعد بسيط لإنشاء ملف مقال جديد جاهز للكتابة في مجلد content/articles
 *
 * مثال:
 *   npm run new-article -- ess-result "نتيجة مباراة جديدة" local
 */
import fs from "node:fs";
import path from "node:path";

const [, , rawSlug, rawTitle, rawCategory] = process.argv;
const validCategories = ["local", "africa", "national", "analysis", "gear"];

const slug = (rawSlug || "")
  .toLowerCase()
  .replace(/[^a-z0-9\-]+/g, "-")
  .replace(/^-+|-+$/g, "");

if (!slug) {
  console.error('استخدم الأمر هكذا: npm run new-article -- my-slug "عنوان الخبر" local');
  process.exit(1);
}

const title = rawTitle || "اكتب عنوان الخبر هنا";
const category = validCategories.includes(rawCategory) ? rawCategory : "local";
const targetDir = path.join(process.cwd(), "content", "articles");
fs.mkdirSync(targetDir, { recursive: true });

const targetPath = path.join(targetDir, `${slug}.md`);
if (fs.existsSync(targetPath)) {
  console.error(`يوجد مقال بنفس الرابط بالفعل (${targetPath}) — اختر اسماً آخر حتى لا يُستبدل القديم.`);
  process.exit(1);
}

const nowIso = new Date().toISOString();
const template = `---
title: "${title.replace(/"/g, '\\"')}"
excerpt: "اكتب هنا ملخصاً سريعاً من سطرين يشرحان للقارئ مضمون الخبر."
category: "${category}"
date: "${nowIso}"
author: "فريق تحرير المدرج"
image: "/images/news/ligue1-action-generic.jpg"
imageAlt: "صورة توضيحية لكرة القدم"
featured: false
draft: false
tags: ["أخبار", "الكرة الجزائرية"]
sources: []
---
اكتب الفقرة الأولى للخبر هنا.

## عنوان فرعي للفقرة الثانية

يمكنك كتابة التفاصيل الكاملة هنا. اترك سطراً فارغاً بين كل فقرة لكي يظهر النص واضحاً ومرتباً.
`;

fs.writeFileSync(targetPath, template, "utf8");
console.log(`تم إنشاء ملف المقال بنجاح: content/articles/${slug}.md`);
console.log(`رابطه بعد النشر سيكون: /news/${slug}`);
