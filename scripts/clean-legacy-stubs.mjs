#!/usr/bin/env node
/**
 * تنظيف آمن وانتقائي لرسائل «روابط هاي كورة» القديمة التي يحوي متنها روابط خارجية إلى hihi2.com
 * (التي تبثّها جدولة خارجية قديمة كل ساعة في الدقيقة :20 بقالب «المصدر: هاي كورة ... اقرأ الخبر كاملاً»).
 *
 * ضمانات صارمة:
 * - لا يمسّ أي رسالة من رسائلنا (رسائلنا المتأكد منها برمجياً بلا أي رابط خارجي إطلاقاً).
 * - شرط الحذف المزدوج: وجود رابط خارجي يحوي «hihi2.com» داخل بلوك الرسالة + وجود «المصدر» أو «هاي كورة» في نصها.
 * - لا يعدّل ذاكرة البوت (state) ولا يُنشر أي رسالة ولا يُرسل إشعارات — فقط deleteMessage لكل الرسائل المطابقة لتلك البصمة وحدها.
 * - لا يفشل الجولة أبداً: أي خطأ شبكة أو قراءة يُتجاهل بأمان ويخرج برمز 0.
 */

import { DEFAULT_CHAT_ID } from "./lib/telegram-common.mjs";

export function findLegacyStubIds(html) {
  const raw = String(html || "");
  const parts = raw.split(/data-post="SportNews2300\//).slice(1);
  const ids = [];
  for (const p of parts) {
    const idNum = Number(p.split('"')[0]);
    if (!Number.isInteger(idNum) || idNum <= 0) continue;
    const extHrefs = (p.match(/href="https?:\/\/[^"]+"/g) || [])
      .map((h) => h.slice(6, -1))
      .filter((u) => !/^https?:\/\/t\.me\//i.test(u));
    const hasHihiLink = extHrefs.some((u) => /hihi2\.com/i.test(u));
    const plain = p.replace(/<[^>]+>/g, " ");
    const looksLikeOldStub = plain.includes("هاي كورة") && (plain.includes("المصدر") || plain.includes("اقرأ"));
    if (hasHihiLink && looksLikeOldStub) ids.push(idNum);
  }
  return [...new Set(ids)].sort((a, b) => a - b);
}

export async function cleanLegacyStubs(env = process.env) {
  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) return { ok: true, deleted: [], reason: "no-token" };
  const chatId = String(env.TELEGRAM_CHAT_ID || DEFAULT_CHAT_ID || "@SportNews2300").trim() || "@SportNews2300";

  const pageUrl = `https://t.me/s/SportNews2300?t=${Date.now()}`;
  const res = await fetch(pageUrl, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; SportNewsCleaner/1.0)" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return { ok: true, deleted: [], reason: `page-http-${res.status}` };
  const html = await res.text();
  const ids = findLegacyStubIds(html).slice(0, 10);

  const deleted = [];
  for (const id of ids) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${token}/deleteMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, message_id: id }),
        signal: AbortSignal.timeout(10000),
      });
      const body = await r.json();
      if (body && body.ok) {
        deleted.push(id);
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    } catch {}
  }
  return { ok: true, deleted };
}

if (process.argv[1] && process.argv[1].endsWith("clean-legacy-stubs.mjs")) {
  cleanLegacyStubs(process.env)
    .then((res) => {
      if (res.deleted && res.deleted.length) {
        console.log(`نظّفنا ${res.deleted.length} من رسائل روابط «هاي كورة» القديمة الخارجية من القناة (${res.deleted.join(", ")}).`);
      } else {
        console.log("القناة نظيفة من رسائل روابط «هاي كورة» القديمة في الصفحة الحالية.");
      }
      process.exit(0);
    })
    .catch((err) => {
      console.log(`تجاهلنا تنبيه تنظيف عارض: ${String(err?.message || err).slice(0, 120)}`);
      process.exit(0);
    });
}
