#!/usr/bin/env node
/**
 * إرسال مقالات «المدرج» إلى قناة Sport News (@SportNews2300) فور نشرها على الموقع.
 *
 * الاستخدام:
 *   node scripts/telegram-notify.mjs content/articles/my-article.md
 *   node scripts/telegram-notify.mjs my-article
 *   node scripts/telegram-notify.mjs --max=1 a.md b.md c.md
 *
 * متغيرات البيئة:
 * - TELEGRAM_BOT_TOKEN (إلزامي للنشر — يُوضع في GitHub Secrets فقط، لا تضعه في الكود).
 * - TELEGRAM_CHAT_ID   (اختياري — الافتراضي جاهز لقناتك: @SportNews2300).
 * - SITE_URL           (اختياري — الافتراضي جاهز لموقعك: https://almudraj.pages.dev).
 *
 * الأمان: لا يحتاج أي حزم npm خارجية، ولا يطبع التوكن أبداً.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_CHAT_ID,
  DEFAULT_SITE_URL,
  loadSiteArticles,
  publishPost,
} from "./lib/telegram-common.mjs";

function resolveFilePath(input) {
  if (input.endsWith(".md")) return path.resolve(process.cwd(), input);
  return path.resolve(process.cwd(), "content", "articles", `${input}.md`);
}

export function parseNotifyArgs(argv) {
  const files = [];
  let max = Infinity;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--max=")) {
      const n = Number(a.slice(6));
      if (Number.isFinite(n) && n > 0) max = Math.floor(n);
    } else if (a === "--max") {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n > 0) max = Math.floor(n);
    } else if (a && !a.startsWith("--")) {
      files.push(a.trim());
    }
  }
  return { files, max };
}

export function runNotify({ files, max = Infinity, dryRun = false } = {}) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token && !dryRun) {
    throw new Error(
      "توكن البوت غير موجود (TELEGRAM_BOT_TOKEN). أضفه في GitHub: Settings → Secrets and variables → Actions."
    );
  }

  // نحوّل كل المدخلات إلى ملفات موجودة ونرتب الأحدث أولاً حسب تاريخ المقال
  const all = loadSiteArticles();
  const resolved = [];
  for (const item of files || []) {
    const full = resolveFilePath(item);
    if (!fs.existsSync(full)) {
      console.error(`تنبيه: ملف المقال غير موجود وسيتم تخطيه: ${item}`);
      continue;
    }
    const slug = path.basename(full, ".md");
    const meta = all.find((a) => a.slug === slug);
    if (meta) resolved.push(meta);
  }

  resolved.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

  const selected = [];
  const deferred = [];
  const seen = new Set();
  for (const a of resolved) {
    if (seen.has(a.slug)) continue;
    seen.add(a.slug);
    if (a.draft) {
      console.log(`تخطي: «${a.title}» مسودة غير منشورة (draft: true).`);
      continue;
    }
    if (selected.length < max) selected.push(a);
    else deferred.push(a);
  }

  if (deferred.length > 0) {
    console.log(
      `حماية من إغراق المشتركين: سيتم إرسال ${selected.length} مقال الآن بدلاً من ${selected.length + deferred.length} دفعة واحدة — المقالات المتبقية (${deferred.map((d) => d.slug).join(", ")}) ستدخل في جدول النشر المسائي التلقائي.`
    );
  }

  if (selected.length === 0) {
    console.log("لا توجد مقالات مؤهلة لإرسالها لقناة تيليجرام. (لم يحدث شيء خاطئ)");
    return Promise.resolve({ ok: true, sent: 0 });
  }

  const chatId = (process.env.TELEGRAM_CHAT_ID || DEFAULT_CHAT_ID).trim();
  const siteUrl = (process.env.SITE_URL || DEFAULT_SITE_URL).trim().replace(/\/+$/, "") || DEFAULT_SITE_URL;

  return (async () => {
    let sent = 0;
    let failed = 0;
    for (const a of selected) {
      const url = `${siteUrl}/news/${encodeURIComponent(a.slug)}/`;
      const imagePath = a.image || "/images/news/derby-stadium-lights.jpg";
      const imageUrl = /^https?:\/\//i.test(imagePath)
        ? imagePath
        : `${siteUrl}${imagePath.startsWith("/") ? "" : "/"}${imagePath}`;

      const post = {
        caption: [
          `⚽ <b>${escapeText(a.title)}</b>`,
          a.excerpt ? escapeText(a.excerpt) : "",
          `🔗 للقراءة على موقع المدرج:\n${url}`,
          `📢 تابعنا وشارك مع أصدقائك:\nhttps://t.me/SportNews2300`,
        ].filter(Boolean).join("\n\n"),
        imageUrl,
        text: "",
        disablePreview: false,
      };
      post.caption = post.caption.slice(0, 1024);
      post.text = post.caption;

      const res = await publishPost(post, { chatId, dryRun });
      if (res.ok) {
        sent++;
        console.log(`${dryRun ? "معاينة لإرسال" : "تم إرسال"}: ${a.title}`);
      } else {
        failed++;
        console.error(`تعذّر إرسال «${a.title}»: ${res.description}`);
      }
      await new Promise((r) => setTimeout(r, 400));
    }

    console.log(`انتهت العملية — عدد الرسائل المرسلة بنجاح: ${sent}`);
    return { ok: failed === 0, sent, failed };
  })();
}

function escapeText(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const parsed = parseNotifyArgs(process.argv.slice(2));
  runNotify(parsed).then(
    (r) => process.exit(r.ok ? 0 : 1),
    (err) => {
      console.error(`❌ خطأ: ${String(err?.message || err).replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[مخفي]")}`);
      process.exit(1);
    }
  );
}
