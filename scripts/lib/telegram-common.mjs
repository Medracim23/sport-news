/**
 * مكتبة مشتركة (بدون أي حزم npm خارجية) لسكربتات نشر تيليغرام الخاصة بموقع «المدرج»
 * وقناة Sport News — @SportNews2300.
 *
 * الأمان أولاً:
 * - لا توجد هنا أي توكنات مكتوبة في الكود.
 * - توكن البوت يُقرأ دائماً من متغير البيئة TELEGRAM_BOT_TOKEN فقط.
 * - لا يُطبع التوكن أبداً في السجلات (يُستبدل تلقائياً بـ [مخفي] عند أي خطأ).
 */

import fs from "node:fs";
import path from "node:path";

export const DEFAULT_CHAT_ID = "@SportNews2300";
export const DEFAULT_SITE_URL = "https://almudraj.pages.dev";
export const CHANNEL_PUBLIC_URL = "https://t.me/SportNews2300";
export const CHANNEL_HANDLE = "@SportNews2300";

export const DEFAULT_SITE_NEWS_IMAGES = [
  "/images/news/derby-stadium-lights.jpg",
  "/images/news/ligue1-action-generic.jpg",
  "/images/news/tactics-chalkboard.jpg",
  "/images/news/warmup-fitness-cones.jpg",
  "/images/news/caf-african-night-ball.jpg",
  "/images/news/caf-africa-night-match.jpg",
];

/* ───────────────────────── 1) نصوص وHTML وXML ───────────────────────── */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  laquo: "«",
  raquo: "»",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

export function decodeEntities(str) {
  return String(str ?? "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&([a-zA-Z]+);/g, (m, name) => NAMED_ENTITIES[name] ?? m);
}

export function stripCdata(text) {
  return String(text ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner) => inner);
}

export function stripHtmlToPlain(str) {
  let s = stripCdata(str);
  // مسافات منطقية بدل الوسوم التي تفصل الفقرات
  s = s.replace(/<(?:br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, " ");
  s = s.replace(/<img\b[^>]*>/gi, " ");
  s = s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ");
  s = s.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  // إزالة بقايا روابط التذييل الخاصة بـ WordPress/Jetpack
  s = s.replace(/The post[\s\S]*appeared first on[\s\S]*$/i, " ");
  s = s.replace(/https?:\/\/\S+/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

/**
 * ينظّف ملخص RSS ويقطعه عند نهاية جملة مكتملة بدل التوقف المفاجئ على "[…]".
 */
export function cleanSummary(descriptionRaw, contentEncodedRaw = "", maxChars = 420) {
  if (!maxChars || maxChars <= 12) return "";
  let raw = descriptionRaw || "";
  // في بعض التغذيات يكون الملخص داخل content:encoded أو فارغاً في description
  let text = stripHtmlToPlain(raw);

  // نضع علامة فاصلة عند أماكن الاختزال […] أو [...] لكي لا تظهر علامة غريبة في نص القناة
  text = text.replace(/\s*(?:\[…\]|\[\.\.\.\]|\[…\]|\(…\))\s*/g, " | ");
  // WordPress أحياناً يطبع [...] أو يترك نصاً معلّقاً بعد «الرابطة المحترفة […]»
  const segments = text.split("|").map((s) => s.trim()).filter(Boolean);

  // الجزء الأول قبل [...] هو النص المكتمل في ملخصات WordPress؛ ما بعده غالباً رابط «اقرأ كاملاً»
  let candidate = (segments[0] || "").trim();

  // إن كان الملخص قصيراً جداً (أقل من 55 حرفاً)، نأخذ النص من content:encoded بدل ترك المنشور بلا شرح
  if (candidate.length < 55 && contentEncodedRaw) {
    const fromContent = stripHtmlToPlain(contentEncodedRaw)
      .replace(/\s*(?:\[…\]|\[\.\.\.\])\s*/g, " ")
      .trim();
    if (fromContent.length > candidate.length) candidate = fromContent;
  }

  if (!candidate) return "";

  // نفضّل القطع عند نهاية جملة (نقطة أو علامة تعجب أو استفهام)
  if (candidate.length > maxChars) {
    const window = candidate.slice(0, maxChars);
    const lastEnd = Math.max(
      window.lastIndexOf("."),
      window.lastIndexOf("!"),
      window.lastIndexOf("؟")
    );
    if (lastEnd >= Math.min(80, maxChars * 0.45)) {
      return window.slice(0, lastEnd + 1).trim();
    }
    const lastSpace = window.lastIndexOf(" ");
    return (lastSpace > 40 ? window.slice(0, lastSpace) : window).trim() + "…";
  }

  // إن بقي نص يبدو مقطوعاً في آخره بدون نقطة نهائية نضيف نقطتين بشكل أنيق فقط عند الحاجة
  return candidate;
}

/* ───────────────────────── 2) قراءة ملفات المقالات (.md) ───────────────────────── */

function parseScalar(raw) {
  const v = raw.trim();
  if (!v) return "";
  if (v === "true") return true;
  if (v === "false") return false;
  if ((v.startsWith('"') && v.endsWith('"') && v.length >= 2)) {
    return v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) {
    return v.slice(1, -1);
  }
  return v;
}

export function parseFrontmatter(content) {
  const m = String(content || "").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const data = {};
  if (!m) return { data, body: String(content || "") };

  const lines = m[1].split(/\r?\n/);
  let currentListKey = null;

  for (const line of lines) {
    const listMatch = line.match(/^\s*-\s+(.*)$/);
    if (currentListKey && listMatch) {
      if (!Array.isArray(data[currentListKey])) data[currentListKey] = [];
      // نتعامل فقط مع القوائم النصية البسيطة (tags) هنا
      if (!listMatch[1].includes(":")) {
        data[currentListKey].push(String(parseScalar(listMatch[1])));
        continue;
      }
      currentListKey = null;
    }

    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) {
      if (!/^\s+\S+:/.test(line)) currentListKey = null;
      continue;
    }
    const [, key, rawVal] = kv;
    if (rawVal.trim() === "") {
      currentListKey = key;
      data[key] = "";
      continue;
    }
    if (rawVal.trim().startsWith("[") && rawVal.trim().endsWith("]")) {
      const inner = rawVal.trim().slice(1, -1);
      const items = [];
      const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|([^,]+)/g;
      let mm;
      while ((mm = re.exec(inner)) !== null) {
        const val = (mm[1] ?? mm[2] ?? mm[3] ?? "").trim();
        if (val) items.push(String(parseScalar(val.startsWith('"') || val.startsWith("'") ? val : JSON.stringify(val))));
      }
      data[key] = items;
    } else {
      data[key] = parseScalar(rawVal);
      currentListKey = null;
    }
  }

  return { data, body: String(content || "").slice(m[0].length) };
}

export function extractArticleHeadings(markdownBody, limit = 3) {
  const out = [];
  const re = /^##\s+(?!#)(.+)$/gm;
  let m;
  while ((m = re.exec(String(markdownBody || ""))) !== null) {
    const clean = m[1]
      .replace(/\*\*/g, "")
      .replace(/\[(.*?)\]\([^)]*\)/g, "$1")
      .replace(/^\d+[\.\-)]\s*/, "")
      .trim();
    if (clean.length >= 8 && clean.length <= 88 && !/^(?:المصادر|خلاصة)/i.test(clean)) {
      out.push(clean);
    }
    if (out.length >= limit) break;
  }
  return out;
}

export function loadSiteArticles(contentDir = path.resolve(process.cwd(), "content", "articles")) {
  if (!fs.existsSync(contentDir)) return [];
  const files = fs.readdirSync(contentDir).filter((f) => f.endsWith(".md"));
  const list = [];
  for (const file of files) {
    const full = path.join(contentDir, file);
    const raw = fs.readFileSync(full, "utf8");
    const { data, body } = parseFrontmatter(raw);
    list.push({
      slug: String(data.slug || file.replace(/\.md$/, "")).trim(),
      title: String(data.title || "").trim(),
      excerpt: String(data.excerpt || "").trim(),
      category: String(data.category || "local").trim(),
      date: data.date ? String(data.date) : "",
      image: String(data.image || "/images/news/derby-stadium-lights.jpg").trim(),
      draft: data.draft === true || String(data.draft).toLowerCase() === "true",
      evergreen: data.evergreen === true || String(data.evergreen).toLowerCase() === "true",
      headings: extractArticleHeadings(body, 3),
    });
  }
  return list.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
}

/* ───────────────────────── 3) قراءة RSS وAtom مباشرة ───────────────────────── */

function readTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = block.match(re);
  return m ? stripCdata(m[1]).trim() : "";
}

function extractAttr(tagText, attr) {
  const re = new RegExp(`${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const m = tagText.match(re);
  return m ? (m[1] ?? m[2] ?? "") : "";
}

export function canonicalizeUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || "").trim().replace(/&amp;/g, "&"));
    const toDelete = [];
    for (const k of u.searchParams.keys()) {
      if (/^utm_/i.test(k) || k === "fbclid" || k === "at_medium" || k === "at_campaign") {
        toDelete.push(k);
      }
    }
    for (const k of toDelete) u.searchParams.delete(k);
    u.hash = "";
    u.hostname = u.hostname.toLowerCase();
    const pathOnly = u.pathname.replace(/\/+$/, "") || "";
    return `${u.protocol}//${u.host}${pathOnly}${u.search}`;
  } catch {
    return String(rawUrl || "").trim();
  }
}

function isPlausibleImageUrl(rawUrl) {
  if (!rawUrl) return false;
  let clean = decodeEntities(String(rawUrl).trim());
  if (clean.startsWith("http://")) clean = "https://" + clean.slice(7);
  if (!clean.startsWith("https://")) return false;
  if (clean.length > 700) return false;
  if (clean.startsWith("https://news.google.com/")) return false;
  try {
    const u = new URL(clean);
    const lower = (u.pathname + u.search).toLowerCase();
    if (lower.endsWith(".gif")) return false; // GIF متحرك لا يصلح كصورة sendPhoto عادية
    if (/(?:gravatar|avatar|profile_images|emoji|mail\.google|sprite|placeholder|blank\.gif|spacer)/i.test(lower)) {
      return false;
    }
    if (/-150x150\.(?:jpe?g|png|webp)$/i.test(u.pathname)) {
      // نحوّل مصغّرة WordPress (150×150) للحجم الكامل الأصلي
      u.pathname = u.pathname.replace(/-150x150(\.(?:jpe?g|png|webp))$/i, "$1");
      clean = u.toString();
    }
    return true;
  } catch {
    return false;
  }
}

export function extractImageFromItem(block, descriptionRaw, contentEncodedRaw) {
  const candidates = [];
  // 1) media:content أو media:thumbnail (مع إعطاء الأولوية للنوع image إن وُجد النوع)
  const mediaContentRe = /<media:content\b[^>]*>/gi;
  let m;
  while ((m = mediaContentRe.exec(block)) !== null) {
    const tag = m[0];
    const type = extractAttr(tag, "type").toLowerCase();
    const medium = extractAttr(tag, "medium").toLowerCase();
    if (type && !type.includes("image")) continue;
    if (medium && medium !== "image") continue;
    candidates.push(extractAttr(tag, "url"));
  }
  candidates.push(extractAttr((block.match(/<media:thumbnail\b[^>]*>/i) || [""])[0], "url"));

  const enclosureRe = /<enclosure\b[^>]*>/gi;
  while ((m = enclosureRe.exec(block)) !== null) {
    const tag = m[0];
    const type = extractAttr(tag, "type").toLowerCase();
    const url = extractAttr(tag, "url");
    if (type.includes("image") || /\.(jpe?g|png|webp)(\?|$)/i.test(url)) {
      candidates.push(url);
    }
  }

  // 3) أول صورة داخل محتوى المقال أو وسم الملخص
  for (const rawHtml of [contentEncodedRaw, descriptionRaw]) {
    if (!rawHtml) continue;
    const imgRe = /<img\b[^>]*>/gi;
    let im;
    let seen = 0;
    while ((im = imgRe.exec(rawHtml)) !== null && seen < 6) {
      const tag = im[0];
      const src = extractAttr(tag, "src") || extractAttr(tag, "data-src");
      if (src && !src.startsWith("data:")) {
        candidates.push(src);
        seen++;
      }
    }
  }

  for (const c of candidates) {
    if (isPlausibleImageUrl(c)) {
      const clean = decodeEntities(String(c).trim()).replace(/^http:\/\//i, "https://");
      try {
        const u = new URL(clean);
        if (/-150x150\.(jpe?g|png|webp)$/i.test(u.pathname)) {
          u.pathname = u.pathname.replace(/-150x150(\.(?:jpe?g|png|webp))$/i, "$1");
          return u.toString();
        }
      } catch {
        // تجاهل
      }
      return clean;
    }
  }
  return "";
}

/**
 * يحوّل نص XML (RSS 2.0 أو Atom) إلى قائمة موحّدة من الأخبار.
 */
export function parseRssFeed(xml, defaultSourceName = "المصدر الرياضي") {
  const text = String(xml || "");
  let blocks = text.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
  const isAtom = blocks.length === 0;
  if (isAtom) blocks = text.match(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi) || [];

  const items = [];
  for (const b of blocks) {
    const title = stripHtmlToPlain(readTag(b, "title"));
    let link = readTag(b, "link");
    if (isAtom || !link) {
      const links = b.match(/<link\b[^>]*>/gi) || [];
      let chosen = "";
      for (const lt of links) {
        const rel = extractAttr(lt, "rel");
        const href = extractAttr(lt, "href");
        if (!href) continue;
        if (rel === "alternate" || !rel) {
          chosen = href;
          break;
        }
        if (!chosen && rel !== "self") chosen = href;
      }
      if (chosen) link = decodeEntities(chosen);
    }
    link = decodeEntities(link.replace(/<[^>]+>/g, "")).trim();

    const descriptionRaw = readTag(b, "description") || readTag(b, "summary");
    const contentEncodedRaw = readTag(b, "content:encoded");
    const pubDate = readTag(b, "pubDate") || readTag(b, "published") || readTag(b, "updated") || readTag(b, "dc:date");
    const sourceTag = readTag(b, "source");
    const guid = readTag(b, "guid") || readTag(b, "id") || link;

    if (!title || !link) continue;

    items.push({
      guid,
      title,
      link,
      canonicalLink: canonicalizeUrl(link),
      summary: cleanSummary(descriptionRaw, contentEncodedRaw, 520),
      imageUrl: extractImageFromItem(b, descriptionRaw, contentEncodedRaw),
      pubDate,
      timestamp: pubDate ? Date.parse(pubDate) : NaN,
      sourceName: stripHtmlToPlain(sourceTag) || defaultSourceName,
    });
  }
  return items;
}

/* ───────────────────────── 4) فلاتر «كرة القدم فقط» بالعربية ───────────────────────── */

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function listToRegex(list) {
  return new RegExp("(?:" + list.map(escapeRe).join("|") + ")", "i");
}

// تعابير لا تعني إلا كرة القدم (لا كرة اليد ولا السلة)
export const HARD_FOOTBALL_RE = listToRegex([
  "كرة القدم", "كرة قدم", "الفيفا", "فيفا",
  "الرابطة الأولى", "الرابطة المحترفة", "رابطة المحترفة", "الرابطة الجزائرية", "الدوري الجزائري", "موبيليس",
  "دوري أبطال أوروبا", "دوري أبطال أفريقيا", "دوري الأبطال",
  "كأس أمم أفريقيا", "أمم أفريقيا", "كأس العالم", "مونديال", "كأس القارات", "كأس الكونفيدرالية", "الكونفيدرالية الأفريقية",
  "الدوري الإنجليزي", "الدوري الإسباني", "الدوري الإيطالي", "الدوري الفرنسي", "الدوري الألماني",
  "الدوري الهولندي", "الدوري البرتغالي", "الدوري التركي",
  "البريميرليغ", "الكالتشيو", "البوندسليغا",
  // أندية الرابطة الجزائرية بأسمائها الواضحة
  "مولودية الجزائر", "مولودية وهران", "المولودية", "مولودية",
  "اتحاد الجزائر", "اتحاد بسكرة", "اتحاد خنشلة", "اتحاد عنابة", "اتحاد بلعباس", "اتحاد سوق أهراس",
  "شبيبة القبائل", "شبيبة الساورة", "شباب بلوزداد", "شباب قسنطينة", "شباب باتنة",
  "شباب عين تموشنت", "شباب عين مليلة", "وفاق سطيف", "أولمبيك أقبو", "أولمبيك المدية",
  "بارادو", "الترجي الرياضي",
  // نجوم المنتخب الجزائري (أحرف مميزة لا تلتبس بغيرها)
  "محرز", "آيت نوري", "ايت نوري", "أيت نوري", "سليماني", "إسلام سليماني",
  "عمورة", "غويري", "بن سبعيني", "بن رحمة", "بونجاح", "بغداد بونجاح", "بن طالب", "فغولي",
  // أندية كبرى يتابعها الجمهور الجزائري بالاسم
  "ريال مدريد", "برشلونة", "باريس سان جيرمان", "باريس سان جرمان",
  "مانشستر سيتي", "مانشستر يونايتد", "ليفربول", "أرسنال", "تشيلسي",
  "بايرن ميونخ", "دورتموند", "يوفنتوس", "جوفنتوس", "أتلتيكو مدريد", "بنفيكا", "بورتو",
  // تعابير ملعبية خاصة بكرة القدم
  "حارس مرمى", "ركلة جزاء", "ركلات جزاء", "ضربة جزاء", "بطاقة حمراء",
]);

export const LOCAL_ALGERIA_RE = listToRegex([
  "الرابطة الأولى", "الرابطة المحترفة", "رابطة المحترفة", "الرابطة الجزائرية", "الدوري الجزائري", "موبيليس",
  "مولودية الجزائر", "مولودية وهران", "المولودية", "اتحاد الجزائر", "اتحاد بسكرة", "اتحاد خنشلة", "اتحاد عنابة",
  "شبيبة القبائل", "شبيبة الساورة", "شباب بلوزداد", "شباب قسنطينة", "شباب باتنة",
  "شباب عين تموشنت", "شباب عين مليلة", "وفاق سطيف", "أولمبيك أقبو", "أولمبيك المدية", "بارادو",
]);

export const ALGERIA_TEAM_OR_STAR_RE = listToRegex([
  "المنتخب الجزائري", "منتخب الجزائر", "أفلام الخضر",
  "محرز", "آيت نوري", "ايت نوري", "أيت نوري", "سليماني", "عمورة", "غويري",
  "بن سبعيني", "بن رحمة", "بونجاح", "فغولي", "بن طالب",
]);

export const CAF_RE = listToRegex([
  "دوري أبطال أفريقيا", "كأس الكونفيدرالية", "الكونفيدرالية الأفريقية", "كأس أمم أفريقيا", "أمم أفريقيا",
]);

const NON_FOOTBALL_SPORT_RE = listToRegex([
  "كرة اليد", "كرة السلة", "كرة الطائرة", "الملاكمة", "الملاكم", "المصارعة", "المصارع",
  "الجودو", "التايكوندو", "الكاراتيه", "ألعاب القوى", "سباق الدراجات", "الفورمولا 1", "الفورمولا وان",
]);

// مواضيع مؤلمة أو جنائية لا نريدها في منشورات آلية مختلطة بالتمرين والتحليل
const HARD_EXCLUDE_RE = listToRegex([
  "حادث سير", "حادث مرور", "حادث تصادم", "حادث انقلاب", "انقلاب حافلة",
  "ترويج المخدرات", "تجارة المخدرات", "مكافحة المخدرات",
  "اغتيال", "تفجير انتحاري", "مجلس الأمن الدولي",
]);

export function isArabicTitle(title) {
  const t = String(title || "");
  const arabicChars = (t.match(/[\u0621-\u064A\u0671-\u06D3]/g) || []).length;
  const totalLetters = (t.match(/[A-Za-z\u0621-\u064A]/g) || []).length || 1;
  return arabicChars >= 8 && arabicChars / totalLetters >= 0.62;
}

/**
 * يتحقق هل الخبر كرة قدم فعلاً ويمنحه درجة أولوية (الأعلى = أولوية أكبر للقناة الجزائرية).
 */
export function classifyFootballItem(item) {
  const title = item.title || "";
  const summary = item.summary || "";
  const titleText = title;
  const full = `${title} ${summary}`;

  if (!isArabicTitle(title)) {
    return { ok: false, score: 0, bucket: "", reason: "non-arabic-title" };
  }
  if (HARD_EXCLUDE_RE.test(full)) {
    return { ok: false, score: 0, bucket: "", reason: "excluded-topic" };
  }

  const hasStrongFootball = HARD_FOOTBALL_RE.test(full);
  if (NON_FOOTBALL_SPORT_RE.test(title) && !/كرة القدم/.test(full) && !LOCAL_ALGERIA_RE.test(full)) {
    return { ok: false, score: 0, bucket: "", reason: "other-sport" };
  }
  if (!hasStrongFootball) {
    return { ok: false, score: 0, bucket: "", reason: "not-football" };
  }

  let score = 20;
  let bucket = "world";
  const titleLocal = LOCAL_ALGERIA_RE.test(titleText);
  const bodyLocal = LOCAL_ALGERIA_RE.test(full);
  const titleStar = ALGERIA_TEAM_OR_STAR_RE.test(titleText);
  const bodyStar = ALGERIA_TEAM_OR_STAR_RE.test(full);
  const titleCaf = CAF_RE.test(titleText);
  const bodyCaf = CAF_RE.test(full);

  if (titleLocal) {
    score = 130;
    bucket = "algeria-league";
  } else if (titleStar || (bodyLocal && titleCaf)) {
    score = 100;
    bucket = "algeria-stars";
  } else if (titleCaf) {
    score = bodyStar ? 95 : 65;
    bucket = "africa-caf";
  } else if (bodyLocal) {
    score = 55;
    bucket = "algeria-summary";
  } else {
    score = 25;
    bucket = "world-football";
  }

  return { ok: true, score, bucket, reason: "ok" };
}

/* ───────────────────────── 5) بصمة العنوان لمنع التكرار والأخبار المكررة ───────────────────────── */

const STOPWORDS = new Set([
  "في", "من", "على", "الى", "الي", "عن", "مع", "بعد", "قبل", "بين", "هذا", "هذه", "ذلك",
  "التي", "الذي", "او", "ثم", "قد", "كل", "تم", "له", "لها", "كان", "كانت", "يكون", "بشان",
  "حول", "خلال", "ضد", "عند", "نحو", "لدى", "لدي", "اذا", "ان", "انه", "هو", "هي", "هم",
  "ما", "ايضا", "اول", "افضل", "اكثر", "حسب", "ضمن", "دون",
]);

export function normalizeArabic(str) {
  return String(str || "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06EDـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .replace(/[^\u0621-\u064Aa-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function titleKeywords(title) {
  const norm = normalizeArabic(String(title || "").replace(/\s+-\s+[^-]+$/, ""));
  return new Set(norm.split(" ").filter((w) => w.length >= 3 && !STOPWORDS.has(w)));
}

export function titlesSimilar(titleA, titleB) {
  const a = titleKeywords(titleA);
  const b = titleKeywords(titleB);
  if (a.size === 0 || b.size === 0) return false;
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  const overlap = common / Math.min(a.size, b.size);
  return common >= 4 && overlap >= 0.62;
}

/* ───────────────────────── 6) قصّ النص وتجهيز المنشورات ───────────────────────── */

export function truncateClean(text, maxChars) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s || s.length <= maxChars) return s;
  const w = s.slice(0, Math.max(0, maxChars - 1));
  const end = Math.max(w.lastIndexOf("."), w.lastIndexOf("!"), w.lastIndexOf("؟"));
  if (end >= Math.floor(maxChars * 0.45)) return w.slice(0, end + 1).trim();
  const sp = w.lastIndexOf(" ");
  return (sp > 20 ? w.slice(0, sp) : w).trim() + "…";
}

export const CHANNEL_FOOTER = `📢 تابعنا وشارك مع أصدقائك:\n${CHANNEL_PUBLIC_URL}`;

/**
 * يبني منشور خبر رياضي يحافظ على رابط النص عند التوجيه (Forward) في تيليجرام.
 * caption = وضع صورة معه (بحد أقصى ~980 حرفاً)، text = وضع نص فقط.
 */
export function composeNewsPost(item) {
  const emoji = item.bucket === "algeria-league" ? "🇩🇿" : item.bucket === "africa-caf" ? "🏆" : "⚽";
  const sourceEsc = escapeHtml(item.sourceName || "المصدر");
  const urlEsc = escapeHtml(item.link);

  const compose = (summaryBudget, titleBudget) => {
    const titleEsc = escapeHtml(truncateClean(item.title, titleBudget));
    const sum = summaryBudget > 0 ? cleanSummary(item.summary, "", summaryBudget) : "";
    let text = `${emoji} <b>${titleEsc}</b>`;
    if (sum) text += `\n\n${escapeHtml(sum)}`;
    text += `\n\n📰 المصدر: ${sourceEsc} — <a href="${urlEsc}">اقرأ التفاصيل</a>`;
    text += `\n\n${CHANNEL_FOOTER}`;
    return text;
  };

  let caption = compose(420, 190);
  for (const [sb, tb] of [[330, 180], [240, 160], [160, 140], [90, 110], [0, 80], [0, 40]]) {
    if (caption.length <= 985) break;
    caption = compose(sb, tb);
  }

  return {
    caption,
    imageUrl: item.imageUrl || "",
    text: caption,
    disablePreview: true,
  };
}

export function composeTipPost(tip, siteUrl) {
  const baseSite = (siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, "");
  const tag = tip.tag || "تطوير المهارات";
  const titleEsc = escapeHtml(`${tip.title}`);
  const bodyPlain = String(tip.body || "").trim();

  const compose = (budget) => {
    // نحافظ على الأسطر والتنسيق (قصّ فقط في الحالات الاستثنائية)
    const bodyText = budget > 0 && bodyPlain.length > budget ? bodyPlain.slice(0, budget).trim() : bodyPlain;
    let text = `🎽 تطوير اللاعب • ${escapeHtml(tag)}\n\n<b>${titleEsc}</b>\n\n${escapeHtml(bodyText)}`;
    if (tip.articleSlug) {
      const artUrl = `${baseSite}/news/${encodeURIComponent(tip.articleSlug)}/`;
      text += `\n\n🔗 دليل مفصّل على موقع المدرج:\n${artUrl}`;
    }
    text += `\n\n${CHANNEL_FOOTER}`;
    return text;
  };

  let caption = compose(0);
  for (const budget of [650, 520, 420, 320]) {
    if (caption.length <= 985) break;
    caption = compose(budget);
  }

  const imagePath = tip.image || DEFAULT_SITE_NEWS_IMAGES[0];
  const imageUrl = /^https?:\/\//i.test(imagePath) ? imagePath : `${baseSite}${imagePath}`;

  return {
    caption,
    imageUrl,
    text: caption,
    disablePreview: false,
  };
}

export function composeArticlePost(article, siteUrl) {
  const baseSite = (siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, "");
  const slugPart = encodeURIComponent(article.slug);
  const articleUrl = `${baseSite}/news/${slugPart}/`;
  const titleEsc = escapeHtml(truncateClean(article.title, 190));

  const compose = (headingCount) => {
    const h = (article.headings || []).slice(0, headingCount);
    let text = `📖 من قلب موقع «المدرج»\n\n⚽ <b>${titleEsc}</b>`;
    if (article.excerpt) text += `\n\n${escapeHtml(truncateClean(article.excerpt, 260))}`;
    if (h.length > 0) {
      text += "\n\nما ستجده في هذا الدليل:";
      for (const line of h) text += `\n▫️ ${escapeHtml(line)}`;
    }
    text += `\n\n🔗 اقرأ المقال كاملاً مجاناً:\n${articleUrl}`;
    text += `\n\n${CHANNEL_FOOTER}`;
    return text;
  };

  let caption = compose(3);
  for (const n of [2, 1, 0]) {
    if (caption.length <= 985) break;
    caption = compose(n);
  }

  const imagePath = article.image || DEFAULT_SITE_NEWS_IMAGES[0];
  const imageUrl = /^https?:\/\//i.test(imagePath) ? imagePath : `${baseSite}${imagePath.startsWith("/") ? "" : "/"}${imagePath}`;

  return {
    caption,
    imageUrl,
    text: caption,
    disablePreview: false,
  };
}

/* ───────────────────────── 7) الاتصال بـ Telegram Bot API بأمان ───────────────────────── */

function sanitizeErrorMessage(msg, token) {
  let out = String(msg || "خطأ غير معروف");
  if (token) out = out.split(token).join("[مخفي]");
  // تنظيف رابط التوكن من عنوان الخطأ إن ظهر
  out = out.replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[مخفي]");
  return out;
}

/**
 * ينفّذ طلب Bot API ولا يرمي استثناء عند أخطاء تيليجرام المنطقية، بل يعيد { ok, data, description, status }
 * ليتمكن المستدعي من التحويل التلقائي من sendPhoto إلى sendMessage عند فشل صورة خارجية.
 */
export async function telegramApi(method, payload, options = {}) {
  const token = (options.token || process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) {
    return { ok: false, status: 0, description: "TELEGRAM_BOT_TOKEN غير موجود في متغيرات البيئة." };
  }
  const url = `https://api.telegram.org/bot${token}/${method}`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(options.timeoutMs || 30000),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) return { ok: true, data: data.result, status: res.status };
    const desc = sanitizeErrorMessage(data.description || res.statusText, token);
    return { ok: false, status: res.status, description: desc };
  } catch (err) {
    const msg = sanitizeErrorMessage(err instanceof Error ? err.message : String(err), token);
    return { ok: false, status: 0, description: msg };
  }
}

/**
 * ينشر منشوراً (صورة + نص وصفي، أو نص فقط عند فشل الصورة تلقائياً).
 * لا يرسل شيئاً في وضع dryRun ويكفي أن يعيد الخطة.
 */
export async function publishPost(post, { chatId, dryRun = false } = {}) {
  const targetChat = (chatId || process.env.TELEGRAM_CHAT_ID || DEFAULT_CHAT_ID).trim();

  if (dryRun) {
    return { ok: true, method: "dry-run", previewMode: post.imageUrl ? "photo (معاينة)" : "text (معاينة)" };
  }

  if (post.imageUrl && post.caption.length <= 1024) {
    const photoRes = await telegramApi("sendPhoto", {
      chat_id: targetChat,
      photo: post.imageUrl,
      caption: post.caption,
      parse_mode: "HTML",
    });
    if (photoRes.ok) return { ok: true, method: "sendPhoto", messageId: photoRes.data?.message_id };
    console.log(`ℹ️ تعذّر إرسال الصورة (${photoRes.description}) — سيتم إرسال المنشور كنص مرتب بدلاً منها.`);
  }

  // حماية طول رسالة النص (حد تيليجرام 4096 حرفاً) دون كسر الوسوم: نرسل نسخة نصية نظيفة عند الضرورة القصوى
  const safeText = post.text.length <= 3900 ? post.text : escapeHtml(stripHtmlToPlain(post.text).slice(0, 3700));

  const msgPayload = {
    chat_id: targetChat,
    text: safeText,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: Boolean(post.disablePreview) },
  };
  let msgRes = await telegramApi("sendMessage", msgPayload);
  // احتياط في حال رفض خيار معاينة الرابط لسبب توافق قديم
  if (!msgRes.ok && /link_preview|parse/i.test(msgRes.description)) {
    msgRes = await telegramApi("sendMessage", {
      chat_id: targetChat,
      text: safeText,
      parse_mode: "HTML",
    });
  }
  if (!msgRes.ok) {
    return { ok: false, description: msgRes.description || "فشل غير معروف في sendMessage" };
  }
  return { ok: true, method: "sendMessage", messageId: msgRes.data?.message_id };
}
