#!/usr/bin/env node
/**
 * سكربت إرسال مقالات موقع «المدرج» إلى قناة تيليجرام.
 *
 * الأمان أولاً:
 * - يقرأ التوكن من متغير البيئة TELEGRAM_BOT_TOKEN فقط (لا يقرأه من ملفات الكود).
 * - لا يطبع التوكن أبداً في سجلات الأخطاء.
 * - يعمل بدون أي حزم خارجية (يعتمد على Node 18+ المدمج في GitHub Actions).
 *
 * الاستخدام:
 *   node scripts/telegram-notify.mjs content/articles/my-article.md
 *   node scripts/telegram-notify.mjs my-article
 */

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2).map((s) => s.trim()).filter(Boolean);

function resolveFile(input) {
  if (input.endsWith(".md")) return path.resolve(process.cwd(), input);
  return path.resolve(process.cwd(), "content", "articles", `${input}.md`);
}

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const meta = { title: "", excerpt: "", draft: false };
  if (!match) return meta;
  const block = match[1];

  const readField = (key) => {
    const re = new RegExp(`^${key}:\\s*(.*)$`, "m");
    const m = block.match(re);
    if (!m) return "";
    let val = m[1].trim();
    if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
      val = val.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    } else if (val.startsWith("'") && val.endsWith("'") && val.length >= 2) {
      val = val.slice(1, -1);
    }
    return val;
  };

  meta.title = readField("title");
  meta.excerpt = readField("excerpt");
  meta.draft = readField("draft").toLowerCase() === "true";
  return meta;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendTelegramMessage(text) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();

  if (!token || !chatId) {
    throw new Error(
      "التوكن أو رقم القناة غير موجود في متغيرات البيئة. ضعهما في GitHub Secrets باسمي TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID."
    );
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
      }),
      signal: AbortSignal.timeout(25000),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      // الوصف القادم من Telegram لا يحتوي عادة على التوكن، لكن نؤمّن النص احتياطاً:
      const safeDesc = String(data?.description || response.statusText).replaceAll(token, "[مخفي]");
      throw new Error(`رفضت خدمة Telegram الطلب (HTTP ${response.status}): ${safeDesc}`);
    }
    return true;
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    throw new Error(raw.replaceAll(token, "[مخفي]"));
  }
}

async function main() {
  if (args.length === 0) {
    console.log("لا توجد ملفات مقالات جديدة لإرسالها لقناة تيليجرام. (لم يحدث شيء خاطئ)");
    process.exit(0);
  }

  const siteUrl = (process.env.SITE_URL || "").trim().replace(/\/+$/, "");
  let failed = 0;
  let sent = 0;

  for (const item of args) {
    const fullPath = resolveFile(item);
    if (!fs.existsSync(fullPath)) {
      console.error(`خطأ: ملف المقال غير موجود: ${item}`);
      failed++;
      continue;
    }

    const content = fs.readFileSync(fullPath, "utf8");
    const meta = parseFrontmatter(content);

    if (meta.draft) {
      console.log(`تخطي: ${path.basename(fullPath)} هو ملف مسودة (draft: true) ولم يُنشر بعد.`);
      continue;
    }

    const slug = path.basename(fullPath, ".md");
    const articleUrl = /^https?:\/\//i.test(siteUrl) ? `${siteUrl}/news/${slug}` : "";

    let message = `⚽ <b>${escapeHtml(meta.title || "خبر جديد من المدرج")}</b>`;
    if (meta.excerpt) message += `\n\n${escapeHtml(meta.excerpt)}`;
    if (articleUrl) message += `\n\n👉 <a href="${escapeHtml(articleUrl)}">اقرأ المقال كاملاً على الموقع</a>`;

    try {
      await sendTelegramMessage(message);
      sent++;
      console.log(`تم الإرسال بنجاح لقناتك: ${meta.title}`);
      // فاصل بسيط لتجنب حدود الإرسال السريع في تيليجرام
      await new Promise((r) => setTimeout(r, 350));
    } catch (err) {
      console.error(`تعذّر إرسال «${meta.title}»: ${err.message}`);
      failed++;
    }
  }

  if (failed > 0) {
    console.error(`فشلت ${failed} عملية إرسال. راجع رسالة الخطأ أعلاه (تأكد أن البوت أُضيف كمشرف في القناة).`);
    process.exit(1);
  }

  console.log(`انتهت العملية. عدد الرسائل المرسلة بنجاح: ${sent}`);
}

main().catch((err) => {
  console.error("توقفت العملية بسبب خطأ غير متوقع:", err?.message || String(err));
  process.exit(1);
});
