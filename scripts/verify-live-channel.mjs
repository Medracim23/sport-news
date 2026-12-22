#!/usr/bin/env node
/**
 * تحقق قراءة فقط من رسائل قناة @SportNews2300 الحقيقية كما تظهر للمتابعين عبر صفحتها العامة https://t.me/s/SportNews2300.
 * - لا يرسل أي رسالة ولا يحتاج توكن ولا يعدل أي ملفات.
 * - يطبع النتائج عبر ::notice لتُقرأ في GitHub API annotations (بحد أقصى 8 إشعارات تحت سقف GitHub البالغ 10 لكل خطوة).
 */
import fs from "node:fs";

function decode(s) {
  return String(s || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&rsquo;/g, "’")
    .replace(/&laquo;/g, "«")
    .replace(/&raquo;/g, "»")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .trim();
}

async function getHtml(url) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15000);
  try {
    const r = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "ar,ar-DZ;q=0.9",
      },
      signal: ac.signal,
    });
    const t = await r.text();
    return { ok: r.ok, status: r.status, text: t };
  } catch (e) {
    return { ok: false, status: 0, text: e.message || String(e) };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  // ننتظر قليلاً حتى يظهر آخر ما نشره البوت في صفحة الويب العامة
  await new Promise((r) => setTimeout(r, 12000));

  const page = await getHtml("https://t.me/s/SportNews2300");
  if (!page.ok) {
    console.log(`::notice title=تعذّر فتح الصفحة العامة للقناة::HTTP ${page.status}`);
    return;
  }

  const blocks = page.text.match(/<div class="tgme_widget_message_wrap[\s\S]*?(?=<div class="tgme_widget_message_wrap|$)/g) || [];
  const posts = blocks.map((b) => {
    const idM = b.match(/data-post="SportNews2300\/(\d+)"/);
    const tmM = b.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const photoM = b.match(/tgme_widget_message_photo_wrap/);
    const dateM = b.match(/<time[^>]*datetime="([^"]+)"/);
    const hasText = Boolean(tmM);
    const rawHtml = tmM ? tmM[1] : "";
    const externalLinks = [...rawHtml.matchAll(/<a[^>]+href="([^"]+)"/gi)]
      .map((m) => m[1])
      .filter((h) => !h.includes("t.me/SportNews2300"));
    return {
      id: idM ? Number(idM[1]) : 0,
      text: tmM ? decode(tmM[1]) : "",
      hasPhoto: Boolean(photoM),
      date: dateM ? dateM[1] : "",
      externalLinks: externalLinks.length,
      // نتحقّق من وجود رابط قابل للنقر عليه («تفاصيل» أو «اقرأ التفاصيل») لا من مجرد ورود كلمة التفاصيل في كلام الخبر («التفاصيل الصغيرة»)
      hasTafasil: /<a\b[^>]*>[^<]*تفاصيل[^<]*<\/a>|اقرأ التفاصيل/.test(rawHtml),
      hasMasdar: /المصدر\s*[:：]/.test(rawHtml),
    };
  }).filter((p) => p.id > 0);

  const lastPosts = posts.slice(-16);
  const lines = lastPosts.map(
    (p) =>
      `#${p.id}${p.hasPhoto ? "🖼️" : ""} [${p.text.length}حرف] (تفاصيل:${p.hasTafasil ? "نعم" : "لا"}، المصدر:${p.hasMasdar ? "نعم" : "لا"}، روابط خارجية:${p.externalLinks}): ${p.text.slice(0, 85).replace(/\n/g, " / ")}`
  );

  const summaryChunks = [];
  for (let i = 0; i < lines.length; i += 5) summaryChunks.push(lines.slice(i, i + 5).join("\n"));
  for (let i = 0; i < Math.min(summaryChunks.length, 4); i++) {
    const cleanMsg = summaryChunks[i].replace(/\r?\n/g, "  ||  ");
    console.log(`::notice title=فهرس آخر رسائل قناة @SportNews2300 الحقيقية (${i + 1})::${cleanMsg}`);
  }

  // اختر آخر منشورين نصيين طويلين (منشورات الأخبار ذات المتن الكامل أو رسائل المتن التابعة) لنقرأ متنها الفعلي
  const bodyPosts = lastPosts.filter((p) => p.text.length >= 200).slice(-2);
  let noticeIdx = 0;
  for (const bp of bodyPosts) {
    for (let c = 0; c < 2; c++) {
      const seg = bp.text.slice(c * 700, (c + 1) * 700);
      if (!seg) continue;
      noticeIdx++;
      if (noticeIdx > 4) break;
      const msg = (`[رقم الرسالة: ${bp.id}، الطول الكلي: ${bp.text.length} حرفاً، تفاصيل:${bp.hasTafasil}، المصدر:${bp.hasMasdar}، روابط خارجية:${bp.externalLinks}] ${seg}`)
        .replace(/\r?\n/g, " / ");
      console.log(`::notice title=النص الحقيقي للرسالة #${bp.id} في القناة (جزء ${c + 1})::${msg}`);
    }
  }

  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      fs.appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `\n## 🔎 تحقق مباشر من رسائل القناة الحقيقية (@SportNews2300)\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n`,
        "utf8"
      );
    } catch {}
  }
}

main().catch((e) => console.log(`::notice title=خطأ غير قاتل في فحص الصفحة العامة::${String(e.message || e).slice(0, 200)}`));
