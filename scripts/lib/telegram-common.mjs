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

  // إزالة روابط "اقرأ أيضاً" وصناديق المنتدى التي تُحقن داخل محتوى بعض المواقع (مثل كووورة)
  candidate = candidate.split(/اقرأ\s+أيضا|اقرأ\s+أيضاً|ناقش الموضوعات|تتبع أحدث أخبار/i)[0].trim();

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
      if (
        /^utm_/i.test(k) ||
        k === "fbclid" ||
        k === "gclid" ||
        k === "traffic_source" ||
        /^at_/i.test(k) ||
        /^cmp/i.test(k) ||
        /^spm/i.test(k)
      ) {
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

/**
 * رابط نظيف بالترميز القياسي المعتمد من تيليجرام (يحذف روابط التتبع الطويلة utm وfbclid وtraffic_source ويُبقي المسار آمنًا).
 */
export function cleanArticleUrl(rawUrl) {
  return canonicalizeUrl(rawUrl);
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
    if (u.pathname.toLowerCase().endsWith(".svg") || u.pathname.toLowerCase().endsWith(".ico")) return false; // تيليجرام لا يرسل SVG كصورة
    if (/logo|favicon|site-icon/i.test(u.pathname)) return false; // لا نضع شعار الجريدة مكان صورة المباراة! (صورة الموقع تأتي من معاينة الرابط أوصورة media)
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

    const cleanLink = cleanArticleUrl(link);
    const catTags = b.match(/<category\b[^>]*>[\s\S]*?<\/category>/gi) || [];
    const categories = catTags
      .map((t) => stripHtmlToPlain(readTag(t, "category") || t.replace(/<\/?category[^>]*>/gi, "")))
      .map((c) => c.trim())
      .filter(Boolean)
      .slice(0, 12);

    items.push({
      guid,
      title,
      link: cleanLink,
      canonicalLink: canonicalizeUrl(cleanLink),
      categories,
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

const PHRASE_WORD_SEP = "[\\s\"'«»\\-–—]+";

function listToRegex(list) {
  const parts = list.map((phrase) =>
    String(phrase).trim().split(/\s+/).map(escapeRe).join(PHRASE_WORD_SEP)
  );
  return new RegExp("(?:" + parts.join("|") + ")", "i");
}

// تعابير لا تعني إلا كرة القدم (لا كرة اليد ولا السلة ولا الرياضيات)
export const HARD_FOOTBALL_RE = listToRegex([
  // مفاهيم وبطولات كرة القدم الأساسية
  "كرة القدم", "كرة قدم", "الفيفا", "فيفا", "اليويفا", "يويفا", "الكاف",
  "دوري أبطال أوروبا", "دوري الأبطال", "أبطال أوروبا", "دوري أبطال أفريقيا", "دوري أبطال آسيا", "الشامبيونز",
  "يوروبا ليغ", "الدوري الأوروبي", "دوري المؤتمر الأوروبي", "مؤتمر أوروبا",
  "كأس أمم أفريقيا", "أمم أفريقيا", "كأس العالم", "مونديال", "كأس القارات", "كأس الكونفيدرالية",
  "الكونفيدرالية الأفريقية", "الكونفدرالية", "كوبا أمريكا", "كأس كوبا",
  "الكرة الذهبية", "الميركاتو", "سوق الانتقالات", "الميرينغي", "البلوغرانا",
  // الدوريات الكبرى والعربية والأفريقية
  "الرابطة الأولى", "الرابطة المحترفة", "رابطة المحترفة", "الرابطة الجزائرية", "الدوري الجزائري", "موبيليس",
  "الدوري الإنجليزي", "دوري إنجلترا", "البريميرليغ", "الدوري الإسباني", "دوري إسبانيا", "الليغا", "الليجا",
  "الدوري الإيطالي", "دوري إيطاليا", "الكالتشيو", "السيري آ",
  "الدوري الألماني", "دوري ألمانيا", "البوندسليغا", "الدوري الفرنسي", "دوري فرنسا",
  "الدوري السعودي", "دوري روشن", "الدوري المصري", "الدوري المغربي", "البطولة الاحترافية المغربية", "الدوري التونسي",
  "الدوري الإماراتي", "الدوري القطري", "الدوري العراقي", "الدوري التركي", "الدوري البرتغالي", "الدوري الهولندي",
  "الدوري البرازيلي", "الدوري الأرجنتيني", "الدوري البلجيكي", "كأس ملك إسبانيا", "كأس فرنسا", "كأس إيطاليا", "كأس الاتحاد الإنجليزي",
  "كأس السوبر الإسباني", "السوبر الإسباني", "السوبر الإيطالي", "السوبر الفرنسي", "السوبر السعودي",
  // أندية الرابطة الجزائرية بأسمائها الواضحة
  "مولودية الجزائر", "مولودية وهران", "المولودية", "مولودية",
  "اتحاد الجزائر", "اتحاد بسكرة", "اتحاد خنشلة", "اتحاد عنابة", "اتحاد بلعباس", "اتحاد سوق أهراس",
  "شبيبة القبائل", "شبيبة الساورة", "شباب بلوزداد", "شباب قسنطينة", "شباب باتنة",
  "شباب عين تموشنت", "شباب عين مليلة", "وفاق سطيف", "أولمبيك أقبو", "أولمبيك المدية", "بارادو",
  "اتحاد العاصمة", "جمعية الشلف", "اتحاد الحراش", "شباب الساورة",
  // أندية أفريقية وعربية كبرى
  "الترجي الرياضي", "الترجي", "بيراميدز", "الزمالك", "الأهلي المصري", "الهلال السعودي", "الهلال يكتسح", "النصر السعودي",
  "النادي الأفريقي", "الإفريقي التونسي", "ماميلودي صنداونز", "صنداونز", "الرجاء الرياضي", "الوداد الرياضي", "الوداد المغربي",
  // أندية إسبانيا
  "ريال مدريد", "برشلونة", "أتلتيكو مدريد", "أتليتيكو مدريد", "أتلتيكو", "أتليتك بيلباو", "أتلتيك بيلباو", "بيلباو",
  "ديبورتيفو لاكورونيا", "ديبورتيفو", "ريال بيتيس", "ريال سوسيداد", "سوسيداد", "إشبيلية", "إسبانيول", "فياريال", "فالنسيا",
  // أندية إنجلترا
  "مانشستر سيتي", "مانشستر يونايتد", "مانشستر يونيتد", "ليفربول", "أرسنال", "آرسنال", "تشيلسي", "توتنهام",
  "نيوكاسل", "أستون فيلا", "برايتون", "وست هام", "إيفرتون", "نوتنغهام فورست", "نوتنغهام", "فولهام", "كريستال بالاس",
  "بورنموث", "بيرنلي", "وولفرهامبتون", "المدفعجية", "الشياطين الحمر",
  // أندية إيطاليا وألمانيا وفرنسا
  "يوفنتوس", "جوفنتوس", "إنتر ميلان", "انتر ميلان", "نادي ميلان", "فريق ميلان", "ميلان يخسر", "ميلان يفوز", "نابولي",
  "نادي روما", "فريق روما", "روما يفوز", "روما في", "لاتسيو", "أتالانتا", "فيورنتينا", "تورينو", "السيدة العجوز",
  "بايرن ميونخ", "بايرن", "دورتموند", "بوروسيا", "لايبزيغ", "ليفركوزن", "شتوتغارت", "البافاري",
  "باريس سان جيرمان", "باريس سان جرمان", "سان جيرمان", "أولمبيك مارسيليا", "مارسيليا", "موناكو",
  // نجوم كرة القدم العالميون والجزائريون
  "محرز", "آيت نوري", "ايت نوري", "أيت نوري", "سليماني", "إسلام سليماني", "الخضر",
  "عمورة", "غويري", "بن سبعيني", "بن رحمة", "بونجاح", "بغداد بونجاح", "بن طالب", "فغولي",
  "مبابي", "هالاند", "فينيسيوس", "بيلينغهام", "لامين يامال", "محمد صلاح", "رونالدو", "ميسي", "نيمار",
  "بنزيما", "مودريتش", "رافينيا", "مرموش", "مورينيو", "أنشيلوتي", "غوارديولا", "زيدان", "دي لا فوينتي",
  "دي بروين", "أراوخو", "إندريك", "اندريك",
  // تعابير ملعبية ونتائج خاصة بكرة القدم
  "حارس مرمى", "حارس المرمى", "ركلة جزاء", "ركلات جزاء", "ضربة جزاء", "ضربات الجزاء", "ركلات الترجيح", "بطاقة حمراء",
  "بثنائية", "بثلاثية", "برباعية", "بخماسية", "تسجيل هدف", "أهداف المباراة", "الهداف",
  "دوري إنجليزي", "دوري إسباني", "دوري إيطالي", "دوري ألماني", "دوري فرنسي",
  "روشن", "السوبر", "طرابزون", "غلطة سراي", "غالاتاسراي", "فنربخشة", "فناربخشة", "بشيكتاش",
  "أتليتكو مدريد", "نابولي", "لاتسيو", "روما يفوز", "أتالانتا", "سوسيداد", "رافينيا", "مبابي",
  "كوبا ليبرتادوريس", "ليبرتادوريس", "تصفيات كأس العالم", "الماتش", "المنتخب المغربي", "المنتخب المصري",
]);

export const LOCAL_ALGERIA_RE = listToRegex([
  "الرابطة الأولى", "الرابطة المحترفة", "رابطة المحترفة", "الرابطة الجزائرية", "الدوري الجزائري", "موبيليس",
  "مولودية الجزائر", "مولودية وهران", "المولودية", "مولودية", "اتحاد الجزائر", "اتحاد العاصمة", "اتحاد بسكرة", "اتحاد خنشلة", "اتحاد عنابة",
  "شبيبة القبائل", "شبيبة الساورة", "شباب الساورة", "شباب بلوزداد", "شباب قسنطينة", "شباب باتنة",
  "شباب عين تموشنت", "شباب عين مليلة", "وفاق سطيف", "أولمبيك أقبو", "أولمبيك المدية", "بارادو",
  "جمعية الشلف", "اتحاد الحراش",
]);

// لقب المنتخب الجزائري «الخضر» بحروف مستقلة (حتى لا يتطابق داخل كلمات مثل «الخضراء»)، مع استبعاد ذكر جنسية أخرى
export const ALGERIA_KHODAR_RE = /(?<![\u0621-\u064A])الخضر(?![\u0621-\u064A])/;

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
  "الجودو", "التايكوندو", "الكاراتيه", "ألعاب القوى", "سباق الدراجات", "الفورمولا 1", "الفورمولا وان", "فورمولا",
  "ضربة قاضية", "ضربات قاضية", "بي إف إل", "يو إف سي", "UFC", "نزال الملاكمة", "كرة المضرب", "السباحة",
]);

// مواضيع مؤلمة أو جنائية أو بيروقراطية لا نريدها في قناة أخبار الكرة
const HARD_EXCLUDE_RE = listToRegex([
  "حادث سير", "حادث مرور", "حادث تصادم", "حادث انقلاب", "انقلاب حافلة",
  "ترويج المخدرات", "تجارة المخدرات", "مكافحة المخدرات", "حبوب منومة",
  "اغتيال", "تفجير انتحاري", "مجلس الأمن الدولي",
  "مخطط أمني", "مخططاً أمنياً", "إجراءات أمنية خاصة", "لصوص يقتحمون منزل", "سرقة منزل لاعب",
  "غزة", "غزّة", "فلسطين", "إسرائيل", "اسرائيل", "أوكرانيا", "اوكرانيا", "حزب الله", "حركة حماس",
  "الحوثيين", "الكرملين", "البيت الأبيض", "النووي", "وفاة مشجع", "مصرع مشجع", "مصرع اللاعب",
]);

export function isArabicTitle(title) {
  const t = String(title || "");
  const arabicChars = (t.match(/[\u0621-\u064A\u0671-\u06D3]/g) || []).length;
  const totalLetters = (t.match(/[A-Za-z\u0621-\u064A]/g) || []).length || 1;
  return arabicChars >= 8 && arabicChars / totalLetters >= 0.62;
}

const WORLD_CLUBS_LEAGUES_RE = listToRegex([
  "ريال مدريد", "برشلونة", "أتلتيكو مدريد", "أتليتيكو مدريد", "أتليتيكو", "مانشستر سيتي", "مانشستر يونايتد",
  "مانشستر يونيتد", "ليفربول", "أرسنال", "آرسنال", "تشيلسي", "توتنهام", "نيوكاسل", "أستون فيلا", "فينيسيوس",
  "يوفنتوس", "جوفنتوس", "إنتر ميلان", "انتر ميلان", "بايرن ميونخ", "بايرن", "دورتموند", "بوروسيا", "غلطة سراي",
  "باريس سان جيرمان", "باريس سان جرمان", "سان جيرمان", "مارسيليا", "موناكو", "نابولي", "طرابزون",
  "دوري أبطال أوروبا", "دوري الأبطال", "أبطال أوروبا", "الدوري الإنجليزي", "دوري إنجلترا", "البريميرليغ",
  "الدوري الإسباني", "دوري إسبانيا", "الليغا", "الليجا", "الدوري الإيطالي", "دوري إيطاليا", "الكالتشيو",
  "الدوري الألماني", "دوري ألمانيا", "البوندسليغا", "الدوري الفرنسي", "دوري فرنسا", "يوروبا ليغ", "الدوري الأوروبي",
  "الدوري التركي", "الدوري البرتغالي", "الدوري الهولندي", "الدوري السعودي", "دوري روشن", "روشن", "السوبر",
  "بثنائية", "بثلاثية", "برباعية", "بخماسية", "ثنائية", "ثلاثية",
  "مبابي", "هالاند", "بيلينغهام", "لامين يامال", "محمد صلاح", "رونالدو", "ميسي", "نيمار", "بنزيما",
  "مرموش", "الميركاتو", "سوق الانتقالات", "الكرة الذهبية", "كأس العالم", "مونديال", "فيفا", "الفيفا",
]);

const MATCH_RESULT_WORDS_RE = listToRegex([
  "فاز", "فازت", "يفوز", "فوز", "هزم", "يهزم", "سقط", "يسقط", "تعادل", "تعادلا", "سحق", "يسحق",
  "اكتسح", "يكتسح", "انتصر", "ينتصر", "بثنائية", "بثلاثية", "برباعية", "بخماسية", "ثنائية", "ركلات الترجيح",
  "يتأهل", "تأهل", "تأهلان", "يصعد",
]);

const TRANSFER_WORDS_RE = listToRegex([
  "الميركاتو", "سوق الانتقالات", "صفقة", "صفقات", "ينتقل", "ينضم إلى", "يعاقد", "تعاقد", "يتعاقد", "يعود إلى",
]);

/**
 * يتحقق هل الخبر كرة قدم فعلاً ويمنحه درجة أولوية: الكرة العالمية ونتائج المباريات والميركاتو في المقدمة دائماً!
 */
export function classifyFootballItem(item) {
  const title = item.title || "";
  const summary = item.summary || "";
  const categoriesText = Array.isArray(item.categories) ? item.categories.join(" ") : "";
  const titleText = title;
  const full = `${title} ${summary} ${categoriesText}`;

  if (!isArabicTitle(title)) {
    return { ok: false, score: 0, bucket: "", scope: "world", reason: "non-arabic-title" };
  }
  if (HARD_EXCLUDE_RE.test(full)) {
    return { ok: false, score: 0, bucket: "", scope: "world", reason: "excluded-topic" };
  }
  if (/القنوات الناقلة|جدول مباريات/i.test(titleText)) {
    return { ok: false, score: 0, bucket: "", scope: "world", reason: "seo-schedule-page" };
  }

  // «بوسليماني» (مثل وزير الاتصال محمد بوسليماني) ليست اللاعب «سليماني» — منع التطابق الفرعي الخاطئ
  const footballText = full.replace(/بوسليماني/g, " ");
  const hasStrongFootball = HARD_FOOTBALL_RE.test(footballText);
  if (NON_FOOTBALL_SPORT_RE.test(title) && !/كرة القدم/.test(full) && !LOCAL_ALGERIA_RE.test(full)) {
    return { ok: false, score: 0, bucket: "", scope: "world", reason: "other-sport" };
  }
  if (!hasStrongFootball) {
    return { ok: false, score: 0, bucket: "", scope: "world", reason: "not-football" };
  }

  const titleKhodar = ALGERIA_KHODAR_RE.test(titleText) && !/السعودي|المغربي|المصري/.test(titleText);
  const algeriaSourceHint = /ennaharonline\.com|echoroukonline\.com/i.test(`${item.feedUrl || ""} ${item.link || ""}`);
  const isNationalTeam =
    /منتخب الجزائر|المنتخب الجزائري/.test(title) ||
    titleKhodar ||
    (/المنتخب الوطني/.test(titleText) &&
      (algeriaSourceHint || /الجزائر|الخضر/.test(full)) &&
      !/المنتخب الوطني[^\n]{0,14}(?:المغربي|السعودي|المصري|التونسي)/.test(titleText));
  const titleLocal = LOCAL_ALGERIA_RE.test(titleText) || titleKhodar || isNationalTeam;
  const bodyLocal = LOCAL_ALGERIA_RE.test(full);
  const titleStar = ALGERIA_TEAM_OR_STAR_RE.test(titleText);
  const titleCaf = CAF_RE.test(titleText);
  const titleWorld = WORLD_CLUBS_LEAGUES_RE.test(titleText);
  const isResult = MATCH_RESULT_WORDS_RE.test(title) || /\b\d+\s*[-–:]\s*\d+\b/.test(title);
  const isTransfer = TRANSFER_WORDS_RE.test(title);

  let score = 90;
  let bucket = "world-football";
  let scope = "world";

  if (titleWorld && !titleLocal) {
    // قلب البوت الجديد: الكرة العالمية (نتائج 160، ميركاتو 150، باقي الأخبار العالمية 140)
    score = 140;
    bucket = "world-football";
    if (isResult) {
      score = 160;
      bucket = "world-results";
    } else if (isTransfer) {
      score = 150;
      bucket = "world-transfer";
    }
    scope = "world";
  } else if (titleStar && !isNationalTeam) {
    // محرز وآيت نوري ونجومنا المحترفون في الأندية الأوروبية والسعودية (مشتركون بين العالمية والجزائرية)
    score = 138;
    if (isTransfer) score += 8;
    bucket = "world-football";
    scope = "world";
  } else if (titleLocal || isNationalTeam) {
    // الكرة الجزائرية مرتبطة بالتشكيلة، لكن لا تطغى على الكرة العالمية بعد الآن
    score = isResult ? 118 : 108;
    if (isNationalTeam) bucket = "algeria-stars";
    else bucket = "algeria-league";
    scope = "algeria";
  } else if (titleCaf) {
    score = isResult ? 118 : 112;
    bucket = "africa-caf";
    scope = "world";
  } else if (bodyLocal) {
    score = 85;
    bucket = "algeria-summary";
    scope = "algeria";
  } else {
    score = 95;
    bucket = "world-football";
    scope = "world";
  }

  return { ok: true, score, bucket, scope, reason: "ok" };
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

const NEWS_HEADER_LABELS = {
  "world-results": "⚽ نتائج المباريات العالمية",
  "world-transfer": "🔄 سوق الانتقالات والميركاتو",
  "world-football": "🌍 الكرة العالمية",
  "africa-caf": "🏆 الكرة الأفريقية",
  "algeria-league": "🇩🇿 الكرة الجزائرية",
  "algeria-stars": "🌟 نجوم الكرة والميركاتو",
  "algeria-summary": "⚽ أخبار كرة القدم",
};

// تلخيص أخبار القناة: استخراج الحقائق المفيدة فقط في جمل تامة مأخوذة من الخبر نفسه بلا أي اختلاق أو روابط أو حشو.
// الهدف: منشور واحد قصير ومريح (~350–700 حرف للمتن، وكابشن كامل ≤940 حرفاً مرئياً كحد أقصى) بلا رسائل متابعة إطلاقاً.
export const NEWS_CHANNEL_BODY_BUDGET = 640;
const NEWS_CHANNEL_CAPTION_PLAIN_MAX = 940;
const NEWS_SHORT_COMPLETE_LIMIT = 620; // الأخبار القصيرة جداً (فلاش/خبر خاطف) تبقى كاملة بفقراتها

const SUMMARY_PROMO_PARA_RE =
  /أضف\s+\S+\s+كمصدر|كمصدر مفضل|مصدرك الأول|تابعونا|تابعنا على|انضم إلى|اشترك في|للاشتراك|للحصول على تنبيهات|قناتنا على|قنواتنا|اقرأ أيضا|اقرأ أيضاً|اقرا ايضا|شاهد أيضا|شاهد أيضاً|موقع كووورة|kooora\.com|أخبار أخرى من|جميع الحقوق محفوظة|على الموقع الرسمي/i;

const SUMMARY_FLUFF_SENT_RE =
  /يأتي قرار .{2,40} في إطار|تأتي هذه الخطوة في|تأتي هذه القرارات في|جاء هذا القرار في|يأتي هذا القرار في إطار/i;

const SUMMARY_PRONE_ATMOSPHERE_RE =
  /حضوراً جماهيرياً كثيفاً|حضور جماهيري كثيف|حماساً كبيراً منذ|أجواء جماهيرية رائعة|وسط فرحة كبيرة من الجماهير/i;

const SUMMARY_GENERIC_PRAISE_RE =
  /واحدة من أ(?:جمل|هم|فضل|رعب)|(?:أجمل|أهم|أفضل) (?:المباريات|مواجهات|صفقات)|نظرا للإثارة الكبيرة|نظراً للإثارة الكبيرة|نظرا لموهبة/i;

const SUMMARY_ACTION_FACT_RE =
  /قرّر|قرر|أعلن|أعلنت|أكد|أكّد|فاز|فوز|هزم|تغلّب|تغلب|تعادل|سجّل|سجل|سجّلت|رحل|ينتقل|انتقل|تعاقد|مدّد|مدد|إصابة|أصيب|يغيب|غاب|طرد|بطاقة حمراء|طُرد|أقال|إقالة|عوقب|غرّم|استدعى|أهداف|هدف|دقيقة|نقطة|نقاط|جولة|مليون|يورو|دولار|إجازة|راحة/i;

const SUMMARY_EDITORIAL_TAIL_RE =
  /،\s*(?:وهو ما|وهي ما|الأمر الذي|ما يضع|بما يضع|وهو أمر|بما يعكس|بما يؤكد|ما يجعل الفريق|وهو ما يجعل|ما يزيد|الذي يرفع من حظوظ)[^.;]*[.!؟]?$/;

const ARABIC_STOPWORDS = new Set([
  "في", "من", "علي", "الي", "عن", "ان", "كان", "كانت", "هو", "هي", "هذا", "هذه", "التي", "الذي", "بعد", "قبل",
  "مع", "عند", "كل", "ما", "لا", "لم", "لن", "او", "قد", "بين", "حتي", "لدي", "له", "لها", "لهم", "به", "بها",
  "على", "الي", "ايضا", "بشكل", "كما", "حيث", "حسب", "وفقا", "ذلك", "فريق", "مباراة", "الدوري",
]);

function normalizeArForMatch(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/\u0640/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[«»"“”'’()()[\]\-–—:،.؛!؟…\/\|]/g, " ");
}

function contentWords(text) {
  const words = normalizeArForMatch(text).split(/\s+/).filter(Boolean);
  const out = [];
  for (let w of words) {
    w = w.replace(/^[وبفك](?=.{3,})/, "").replace(/^ال(?=.{3,})/, "");
    if (w.length < 3 || ARABIC_STOPWORDS.has(w)) continue;
    out.push(w);
  }
  return [...new Set(out)];
}

function overlapRatio(aWords, bWords) {
  if (!aWords.length || !bWords.length) return 0;
  const bSet = new Set(bWords);
  let hits = 0;
  for (const w of aWords) if (bSet.has(w)) hits++;
  return hits / Math.min(aWords.length, bWords.length);
}

function cleanSummaryBaseText(s) {
  return String(s || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/www\.\S+/gi, "")
    .replace(/#[^\s،.؛!?«»"]+/g, "")
    .replace(/\u00ab/g, "«")
    .replace(/\s+/g, " ")
    .replace(/\s+([،.;:!؟])/g, "$1")
    .trim();
}

function stripSourceLeadPrefix(s) {
  let t = String(s || "").trim();
  // إزالة بداية النسب الطويلة للصحيفة/الموقع فقط (مثل: ووفقا لصحيفة "الرياضية" السعودية، أو كما ذكرت صحيفة "X"،) مع الإبقاء على نص الحقيقة
  t = t.replace(/^و?(?:وفقا|وفقاً)\s+ل(?:ـ|)\s*(?:صحيفة|موقع|وكالة)?\s*[«"“]?[^،:]{0,42}[»"”]?\s*،\s*/i, "");
  t = t.replace(/^(?:كما\s+)?(?:أوردت|ذكرت|نقلت|كشفت)\s+(?:صحيفة|موقع|شبكة|إذاعة)\s+[«"“]?[^،:]{0,38}[»"”]?\s+(?:أن|بأن)\s*/i, "");
  if (/^حسب\s+(?:صحيفة|موقع|إعلام)/.test(t) && t.includes("،")) t = t.slice(t.indexOf("،") + 1).trim();
  return t;
}

function compactEditorialTail(s) {
  let t = String(s || "").trim();
  // إزالة ذيل الشارح التفسيري المتكرر بعد الفاصلة (وهو ما يضع الفريق... إلخ) مع الحفاظ على نهاية جملة تامة
  if (!/[«"“]/.test(t) && SUMMARY_EDITORIAL_TAIL_RE.test(t)) {
    t = t.replace(SUMMARY_EDITORIAL_TAIL_RE, ".");
  }
  // اختصار الجمل الطويلة جداً ذات الأذيال الممتدة بعد «مشيرا إلى أن» / «لافتا إلى أن» فقط إن بقيت >260 حرفاً قبلها معلومة كاملة
  if (t.length > 270) {
    const m = t.match(/^([^.;]{70,215}،[^.;]{0,90})\s+(?:مشيرا|لافتا|مؤكدا)\s+إلى\s+أن\s+/);
    if (m) t = m[1].trim().replace(/[،\s]+$/, "") + ".";
  }
  return t;
}

function cleanPickedSentence(raw) {
  let s = stripSourceLeadPrefix(String(raw || "").trim());
  s = s.replace(/^(?:من جانبه|ومن جانبه|من جهته|ومن جهته|في السياق ذاته|وفي السياق ذاته|بدوره|وبدوره|كما علمت «[^»]{1,20}»،)[،,]?\s*/, "");

  // تنظيف ذيول النسب للصحف داخل جمل التصريحات (مثل: قال الرومي في تصريحات لـ" الرياضية ": "...") مع إبقاء الفكرة كاملة
  s = s.replace(/\s+في تصريحات\s+(?:لـ\s*|لصحيفة\s+|لقناة\s+)[«"“\s]*[^"”»:\n]{0,35}[»"”]?\s*:/g, ":");
  s = s.replace(/\s+في تصريحات صحفية/g, "");

  // اختصار تغليف المؤتمرات الصحفية الطويل قبل علامتي التنصيص بطريقة فهرسة واضحة ومضمونة
  for (const marker of ["خلال المؤتمر الصحفي", "في المؤتمر الصحفي", "خلال تصريحات صحفية", "في تصريحات خاصة"]) {
    const mi = s.indexOf(marker);
    const ci = s.indexOf(":");
    if (mi > 0 && mi < 90 && ci > mi && ci - mi < 90) {
      const afterColon = s.slice(ci + 1, ci + 8);
      if (/[«"“]/.test(afterColon)) {
        const leadWords = s.slice(0, mi).replace(/^و(?=أضاف|أكد|قال|كشف|شدد)/, "").trim().split(/\s+/).slice(0, 3).join(" ");
        if (leadWords.length >= 4) {
          s = `${leadWords}${s.slice(ci)}`;
          break;
        }
      }
    }
  }

  // إزالة واو العطف الحرفية في أول الجملة المختارة حتى لا تعتمد على جملة محذوفة
  s = s.replace(/^و(?=(?:تعود|تحتل|أضاف|أكد|أوضح|قال|وصف|كشف|أشار|شدد|أعلن|رفض|طالب|أردف|تابع|أكمل|حسب|ذكر|نقل|ألغى|أجرى|يحتاج|يرى|لم|لا|بعد|في|لكن|إذا)\s)/, "");

  // إزالة بعض الروتوش الإنشائية في آخر الجملة مثل «وسط فرحة كبيرة من الجماهير في المدرجات»
  s = s.replace(/\s+(?:وسط|مع)\s+(?:فرحة|بهجة)\s+كبيرة[^.]{0,50}\.?$/i, ".");

  s = compactEditorialTail(s).trim();
  s = s.replace(/،\s*\./g, ".").replace(/\.\s*\./g, ".").replace(/\s{2,}/g, " ");
  // إن ذُكرت المدينة مرتين مثل «على ملعب النادي في جدة، ... ملعب ... في جدة» نحذف الشق الأول المكرر للمدينة
  const mCity = s.match(/^([^.;]+،)\s*على ملعب النادي في ([\u0621-\u064A]{3,15})،\s*(.+)$/);
  if (mCity && mCity[3].includes(mCity[2])) {
    s = `${mCity[1]} ${mCity[3]}`;
  }
  s = s.replace(/\s{2,}/g, " ").trim();
  if (!/[.!؟:»"]$/.test(s)) s += ".";
  return s;
}

function resolveContinuationSpeaker(sentence, speakerFull) {
  if (!speakerFull) return sentence;
  const m = sentence.match(/^و?(أضاف|تابع)\s+(.+?)\s+(أن|بأن)(?=\s)/);
  if (!m) return sentence;
  const shortParts = speakerFull.split(/\s+/).filter(Boolean);
  const shortName = shortParts.length >= 2 ? shortParts[shortParts.length - 1] : speakerFull;
  if (!/^[\u0621-\u064A]{2,}$/.test(shortName)) return sentence;
  if (m[2].includes(shortName)) return sentence;
  return sentence.replace(/^و?(أضاف|تابع)\s+.+?\s+(أن|بأن)(?=\s)/, (_full, verb, conj) => `${verb} ${shortName} ${conj}`);
}

export function summarizeArabicNews(titlePlain, rawParagraphs) {
  const title = String(titlePlain || "").replace(/\s+/g, " ").trim();
  const cleanParas = [];
  for (const raw of Array.isArray(rawParagraphs) ? rawParagraphs : []) {
    const p = cleanSummaryBaseText(raw);
    if (!p || p.length < 18) continue;
    if (SUMMARY_PROMO_PARA_RE.test(p) && p.length < 340) continue;
    if (/^المصدر\s*[:：]/.test(p)) continue;
    cleanParas.push(p);
  }

  const allCleanJoined = cleanParas.join(" ").replace(/المصدر\s*[:：]\s*[^.،]{1,40}[،.]?/g, "");
  if (!allCleanJoined || allCleanJoined.length < 25) return [];

  // الأخبار القصيرة جداً تبقى كاملة ونظيفة في رسالة واحدة
  if (cleanParas.length <= 4 && allCleanJoined.length <= NEWS_SHORT_COMPLETE_LIMIT) {
    const shortOut = [];
    for (const p of cleanParas) {
      // الفقرة القصيرة قد تضم جملتين قصيرتين — نبقيها فقرة كاملة كما وردت ما لم تُطهر من بادئة النسب
      const s = stripSourceLeadPrefix(p).replace(/^المصدر\s*[:：]\s*[^.،]{1,40}[،.]?\s*/, "");
      const out = s.trim();
      if (out.length >= 18 && !shortOut.some((x) => overlapRatio(contentWords(x), contentWords(out)) > 0.85)) shortOut.push(out);
    }
    return shortOut.slice(0, 4);
  }

  // تقسيم الفقرات الطويلة إلى جمل مكتملة (تُبقي ما بداخل علامتي التنصيص متصلاً قدر الإمكان)
  const candidates = [];
  cleanParas.forEach((para, pIdx) => {
    const fixed = para.replace(/([.!؟])\s*(?=[«"“])/g, "$1 ");
    const rawSentences = fixed
      .split(/(?<=[.!؟]["'»”)\]]*)\s+|\n+/u)
      .map((s) => s.trim())
      .filter((s) => s.length >= 25);

    for (const rs of rawSentences) {
      // نستبعد الجمل الدعائية أو جمل «المصدر» دائماً مهما كان طولها حتى لا تختلط بالحقائق الكروية
      if (rs.includes("المصدر") || SUMMARY_PROMO_PARA_RE.test(rs)) continue;
      if (/^شاهد الفيديو/.test(rs) || rs.includes("متابعة التغريدة")) continue;
      candidates.push({ raw: rs, pIdx, idx: candidates.length });
    }
  });

  if (!candidates.length) return [];

  // معالجة استبدال الألقاب الفضفاضة في جمل «وأضاف ... أن» باسم المتكلم الحقيقي من المقال نفسه قبل تقييم الصلة بالعنوان
  const prepared = [];
  let speakerFull = "";
  for (const c of candidates) {
    const cleaned = cleanPickedSentence(c.raw);
    if (!speakerFull) {
      const mDirect = cleaned.match(/(?:^|\s)(?:قال|وصف)\s+([\u0621-\u064A'’]{2,16}(?:\s+[\u0621-\u064A'’]{2,16}){0,3}?)(?=\s*(?:،|:|\sفي\s|\sأن\s|\sبأن\s))/);
      if (mDirect && mDirect[1] && !/(الفريق|المباراة|المدرب|اللاعب|الكلاسيكو|الجمهور)/.test(mDirect[1])) {
        speakerFull = mDirect[1].replace(/[«»"]/g, "").trim();
      }
    }
    const text = cleanSummaryBaseText(resolveContinuationSpeaker(cleaned, speakerFull)).replace(/المصدر\s*[:：]\s*[^.،]{1,40}[،.]?/g, "").trim();
    if (text.length < 28 || text.length > 440) continue;
    prepared.push({
      text,
      pIdx: c.pIdx,
      idx: c.idx,
      words: contentWords(text),
      baseScore: 0,
    });
  }
  if (!prepared.length) return [];

  // كلمات العنوان المهمة (نتجاهل الكلمات العامة جداً لتركيز الصلة على الأسماء والأرقام والقرارات)
  const titleKeyWords = contentWords(title).filter(
    (w) => !["مباراة", "كوره", "دوري", "لقب", "فريق", "خبر", "تفصيليه"].includes(w)
  );

  const seenTitlesOrGeneric = new Set();
  const titleNormAll = normalizeArForMatch(title);
  // دلالات العنوان النوعية: «تحذير» في العنوان تعني أن جمل التحذير/الأخطاء/الأزمة أهم من جمل الثناء على جمال المباراة
  const titleIsWarning = /تحذير|تنبيه|قلق|غضب|أزمة|خطأ|اتهام|هجوم حاد|انتقاد|تحذر|يحذر/.test(title);
  const titleHasCoachOrCaptain = /مدرب|قائد|نجم|لاعب|حكم/.test(titleNormAll);

  for (const item of prepared) {
    const tNorm = normalizeArForMatch(item.text).replace(/\s+/g, " ");
    let score = 0;

    // تفضيل خفيف للجمل المبكرة دون الالتزام بها حرفياً إن كانت حشواً
    if (item.idx === 0) score += 6;
    score += Math.max(0, 2 - Math.floor(item.idx / 5));

    // الصلة بكلمات العنوان المهمة
    let titleHits = 0;
    const countedTokens = new Set();
    for (const tw of titleKeyWords) {
      if (tw.length < 3 || countedTokens.has(tw)) continue;
      if (tNorm.includes(tw)) {
        titleHits++;
        countedTokens.add(tw);
      }
    }
    score += Math.min(14, titleHits * 3.5);

    // أرقام الحقائق (نتائج، دقائق، نقاط، مبالغ، تواريخ)
    const nums = item.text.match(/\d+(?:[.,]\d+)?/g) || [];
    score += Math.min(9, new Set(nums).size * 2.5);
    if (/\d+\s*[-–]\s*\d+/.test(item.text)) score += 4;

    // الفعل الخبري الفعلي (قرار، فوز، هدف، طرد، تعاقد، إصابة، إجازة...)
    if (SUMMARY_ACTION_FACT_RE.test(item.text)) score += 4;
    if (/(إجازة|راحة|عودة تدريبات|تدريبات.*يوم|ملعب.*جدة|مستشفى|جراحة)/.test(item.text)) score += 4;

    // كلمات الترتيب والرصيد
    if (/(ترتيب|رصيد|نقطة|نقاط|المركز|هداف|صدارة)/.test(item.text)) score += 3;
    // معلومات طبية أو إصابية محددة لها قيمة خبرية مباشرة
    if (/(يعاني من|تبين أنه|شد عضلي|تمزق|إصابة عضلية|الفحوصات الطبية|الفحوصات اللازمة|الأشعة|الغياب لمدة|سيغيب عن)/.test(item.text)) score += 12;
    if (/شد عضلي|تمزق.*(?:الرباط|العضلة|الخلفية)|أشعة/.test(item.text)) score += 6;
    // معلومة الترتيب والرصيد المباشرة
    if (/برصيد\s*\d+|في المركز\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|\d+)|يحتل .* المركز/.test(item.text)) score += 7;
    // مكافأة الصفقة المعلنة أو قيمتها الرسمية
    if (/(تعاقده رسمياً|توقيع عقود|وقّع على عقود|بقيمة\s*\d+|كُلفت\s+\d+|\d+\s*مليون\s*(?:يورو|دولار))/.test(item.text)) score += 5;

    // مكافأة القيمة الإخبارية في التصريحات (قرار فني، رأي صريح، تحذير، أحقية، معالجة أخطاء)
    if (/(كان الأحق|لا يبدو|يحتاج إلى|أخطاء دفاعية|أخطائه|لم يكن مستحق|ظلم|تحكيم|تعليمات خاطئة)/.test(item.text)) score += titleIsWarning ? 16 : 6;
    if (/(عاد|يتدرب|يعود يوم|تنطلق التدريبات|سيعود|يعود غدا)/.test(item.text)) score += 3;

    // تفضيل طول الجملة المريح للقراءة
    if (item.text.length >= 55 && item.text.length <= 235) score += 3;

    // عقوبات الحشو والإعادة والثناء العام والأجواء الجماهيرية
    if (SUMMARY_FLUFF_SENT_RE.test(item.text)) score -= 40;
    if (SUMMARY_PRONE_ATMOSPHERE_RE.test(item.text)) score -= 25;
    if (SUMMARY_GENERIC_PRAISE_RE.test(item.text)) score -= titleIsWarning ? 38 : 32;
    if (/تعويض غياب قائد هجومه|عناصر قادرة على تعويض/.test(item.text) && !/إصابة|غياب لمدة|أسابيع|أيام/.test(item.text)) score -= 4;
    if (/تقلبات كبيرة في النتيجة|بقوة هجومية واضحة|هشاشة دفاعية|شهدت إثارة/.test(item.text)) score -= 12;
    if (/مواجهة قوية ومفتوحة/.test(item.text)) score -= 10;
    // الجمل الإحصائية التذييلية القديمة المبتدئة بـ«وكان ... قد» ثانوية أمام قرارات وأخبار اليوم
    if (/^وكان\s/.test(item.text)) score -= 6;
    // عبارات الحشو الإخبارية عن حضور مسؤولين أو كبار النادي بلا معلومة قرار
    if (/وسط حضور كبار مسؤولي|في أجواء رائعة من الجماهير/.test(item.text)) score -= 5;

    item.baseScore = score;
  }

  // جملة البداية الخبرية (الليد) تدخل أولاً إن كانت خبرية صالحة، ثم نكمل بأعلى جمل معلومة غير متشابهة
  const chosen = [];
  const budget = NEWS_CHANNEL_BODY_BUDGET; // ~640 حرفاً كحد أقصى للمتن الملخّص (3 غالباً وتصل 4 حقائق فقط)
  let totalLen = 0;
  const tooSimilar = (w) => chosen.some((c) => overlapRatio(w, c.words) >= 0.52 || overlapRatio(c.words, w) >= 0.52);
  const addCandidate = (c, localCap = budget) => {
    const addedLen = chosen.length ? c.text.length + 2 : c.text.length;
    if (totalLen + addedLen > localCap) return false;
    chosen.push(c);
    totalLen += addedLen;
    return true;
  };

  // نبدأ بأفضل جملة في أول 3 جمل من المتن (ليد الخبر الأساسي) ما لم تكن حشواً صرفاً
  const leadPool = prepared.filter((x) => x.idx <= 2 && !SUMMARY_FLUFF_SENT_RE.test(x.text)).sort((a, b) => b.baseScore - a.baseScore);
  if (leadPool.length) addCandidate(leadPool[0]);

  // نختار حتى 4 جمل كحد أقصى لكن بلا ملء إجباري بكلام حشو:
  // - أول 3 حقائق تدخل إن كانت حقائق خبرية صالحة (درجتها مقبولة وغير متشابهة).
  // - الجملة الرابعة لا تُضاف إلا إن كانت ذات قيمة واضحة (score ≥ 13) ضمن ميزانية المتن (≤640 حرفاً)؛ فيكون الناتج غالباً 3 جمل مركزة ونادراً 4.
  const sorted = [...prepared].sort((a, b) => (b.baseScore !== a.baseScore ? b.baseScore - a.baseScore : a.idx - b.idx));
  let rounds = 0;
  while (chosen.length < 4 && rounds < 40) {
    rounds++;
    let progressed = false;
    for (const c of sorted) {
      if (chosen.includes(c)) continue;
      const minScoreForSlot = chosen.length < 1 ? -20 : chosen.length < 3 ? 4 : 13;
      if (c.baseScore < minScoreForSlot) continue;
      if (tooSimilar(c.words)) continue;
      if (addCandidate(c, budget)) {
        progressed = true;
        break;
      }
    }
    if (!progressed) break;
  }

  // لو ضاقت الميزانية على جملٍ عملاقة ولم نختر إلا 1 أو 2 جملة، نُعيد المحاولة بقبول جملة قصيرة إضافية
  if (chosen.length < 2 && totalLen < budget * 0.6) {
    for (const c of sorted) {
      if (chosen.includes(c) || c.text.length > 220 || tooSimilar(c.words)) continue;
      if (totalLen + c.text.length + 2 <= budget + 40) addCandidate(c);
      if (chosen.length >= 3) break;
    }
  }

  // ترتيب الجمل المختارة بترتيب ورودها المنطقي الأصلي داخل المقال (مع بقاء الليد في الصدارة)
  chosen.sort((a, b) => a.idx - b.idx);

  // فلتر أخير حمايةً لشروط القناة الصارمة (لا روابط ولا «المصدر» ولا هاشتاقات)
  return chosen
    .map((c) => c.text.replace(/المصدر/g, "البيانات").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 20);
}

/**
 * بناء منشور خبر كروي ملخّص ومريح في رسالة واحدة فقط داخل القناة بلا روابط مقالات خارجية ولا رسائل متابعة.
 * - الأخبار القصيرة جداً تبقى كاملة، والأخبار الطويلة تُختصر عبر summarizeArabicNews لأهم الحقائق (3–4 جمل تامة حقيقية من المتن).
 * - يدخل المتن الملخّص كاملاً في الكابشن مع الصورة (≤940 حرفاً مرئياً) وفي رسالة النص الاحتياطية معاً، فلا توجد photoExtras ولا textExtras.
 * - disablePreview = true دائماً.
 */
export function composeNewsPost(item) {
  const headerLine = NEWS_HEADER_LABELS[item.bucket] || "⚽ أخبار الكرة العالمية";
  const titlePlain = String(item.title || "").replace(/\s+/g, " ").trim();
  const introPlainHtml = `${headerLine}\n\n<b>${escapeHtml(truncateClean(titlePlain, 180))}</b>`;

  const paragraphs = Array.isArray(item.bodyParagraphs) ? item.bodyParagraphs : [];
  const summaryBlocks = summarizeArabicNews(titlePlain, paragraphs);

  const chosenTexts = summaryBlocks.length
    ? summaryBlocks
    : (() => {
        const s = cleanSummary(item.summary || "", "", 600)
          .replace(/https?:\/\/\S+/gi, "")
          .replace(/#[^\s،.؛!?]+/g, "")
          .replace(/المصدر/g, "")
          .trim();
        return s ? [s] : [];
      })();

  // نحافظ دائماً على سقف 940 حرفاً مرئياً كحد أقصى ليُرسل الكل داخل كابشن الصورة بلا أي رسائل متابعة
  let bodyText = chosenTexts.join("\n\n");
  if (!bodyText) {
    const firstRaw = (paragraphs || []).map((p) => cleanSummaryBaseText(p)).find((p) => p.length >= 25 && !SUMMARY_PROMO_PARA_RE.test(p)) || "";
    bodyText = firstRaw.split(/(?<=[.!؟])\s+/u)[0]?.slice(0, 480) || "";
    if (bodyText && !/[.!؟:»"]$/.test(bodyText)) bodyText += ".";
  }
  let capText = `${introPlainHtml}\n\n${escapeHtml(bodyText)}`;
  if (stripHtmlToPlain(capText).length > NEWS_CHANNEL_CAPTION_PLAIN_MAX) {
    const budgetLeft = NEWS_CHANNEL_CAPTION_PLAIN_MAX - stripHtmlToPlain(introPlainHtml).length - 3;
    const trimmed = (bodyText || titlePlain || "أبرز ما جاء في الخبر").slice(0, Math.max(80, budgetLeft));
    // إن لزم قصّ رغم أن هذا نادر جداً، نُقصّ عند آخر مسافة
    const lastSp = trimmed.lastIndexOf(" ");
    bodyText = (lastSp > 60 ? trimmed.slice(0, lastSp) : trimmed).replace(/[،\s]+$/, "") + "…";
    capText = `${introPlainHtml}\n\n${escapeHtml(bodyText)}`;
  }

  const fullTextHtml = `${introPlainHtml}\n\n${escapeHtml(bodyText)}`;

  return {
    caption: capText,
    imageUrl: item.imageUrl || "",
    text: fullTextHtml,
    photoExtras: [],
    textExtras: [],
    extraTexts: [],
    disablePreview: true,
  };
}

/**
 * منشور تصريح حقيقي للاعبين أو المدربين كما ورد في متن الخبر (بلا اختلاق ولا روابط خارجية).
 */
export function composeStatementPost(statementText, imageUrl = "") {
  const clean = String(statementText || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const safe = escapeHtml(truncateClean(clean, 3300));
  const full = `🎙️ تصريحات اللاعبين والمدربين\n\n${safe}`;
  return {
    caption: full,
    imageUrl: "",
    text: full,
    extraTexts: [],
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
  const ac = new AbortController();
  const timeoutMs = options.timeoutMs || 30000;
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ac.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) return { ok: true, data: data.result, status: res.status };
    const desc = sanitizeErrorMessage(data.description || res.statusText, token);
    return { ok: false, status: res.status, description: desc };
  } catch (err) {
    const msg = sanitizeErrorMessage(err instanceof Error ? err.message : String(err), token);
    return { ok: false, status: 0, description: msg };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * يرفع ملف فيديو MP4 كفيديو أصلي داخل قناة تيليجرام عبر sendVideo Multipart (FormData) ليُشاهد داخل القناة نفسها بمشغّل تيليجرام.
 * ملاحظة تقنية مهمة: لا نرسل حقل video كرابط URL خارجي لأن تيليجرام يرفض ملفات >20MB المسحوبة بالرابط (مقاطع الأهداف ~45MB)!
 * ولا نضبط ترويسة Content-Type يدوياً مع FormData ليضع fetch حدود multipart تلقائياً بشكل صحيح.
 */
export async function sendVideoMultipart(opts = {}, options = {}) {
  if (options.dryRun || opts.dryRun) {
    return { ok: true, method: "sendVideo", messageId: null, messagesSent: 0 };
  }
  const token = (options.token || process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) {
    return { ok: false, status: 0, description: "TELEGRAM_BOT_TOKEN غير موجود في متغيرات البيئة." };
  }
  const targetChat = (opts.chatId || options.chatId || process.env.TELEGRAM_CHAT_ID || DEFAULT_CHAT_ID).trim();
  const bytes = opts.video || opts.buffer;
  if (!bytes || !bytes.length) {
    return { ok: false, status: 0, description: "ملف الفيديو فارغ." };
  }

  const ac = new AbortController();
  const timeoutMs = options.timeoutMs || 90000;
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const fd = new FormData();
    fd.append("chat_id", targetChat);
    fd.append("supports_streaming", "true");
    const dur = Number(opts.duration || 0);
    if (Number.isFinite(dur) && dur >= 1) fd.append("duration", String(Math.round(dur)));
    const cap = String(opts.caption || "").trim();
    if (cap) {
      fd.append("caption", stripHtmlToPlain(cap).length <= 1020 ? cap : cap.slice(0, 950));
      fd.append("parse_mode", "HTML");
    }
    fd.append("video", new Blob([bytes], { type: "video/mp4" }), String(opts.filename || "video.mp4"));

    const res = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
      method: "POST",
      body: fd,
      signal: ac.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return { ok: true, method: "sendVideo", data: data.result, messageId: data.result?.message_id || null, messagesSent: 1, status: res.status };
    }
    const desc = sanitizeErrorMessage(data.description || res.statusText, token);
    return { ok: false, status: res.status, description: desc };
  } catch (err) {
    const msg = sanitizeErrorMessage(err instanceof Error ? err.message : String(err), token);
    return { ok: false, status: 0, description: msg };
  } finally {
    clearTimeout(timer);
  }
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * ينشر منشوراً (صورة + كابشن متبوع برسائل المتن المتبقية، أو رسائل نصية متسلسلة عند غياب الصورة).
 * لا يرسل شيئاً في وضع dryRun. ولا يُرجع ok=true إلا إذا نجح الإرسال الأساسي للمنشور.
 * معاينة الروابط تُضبط عبر post.disablePreview (وفي منشورات الأخبار مُعطّلة دائماً).
 */
export async function publishPost(post, { chatId, dryRun = false } = {}) {
  const targetChat = (chatId || process.env.TELEGRAM_CHAT_ID || DEFAULT_CHAT_ID).trim();

  if (dryRun) {
    return { ok: true, method: "dry-run", previewMode: post.imageUrl ? "photo (معاينة)" : "text (معاينة)", messagesSent: 0 };
  }

  const disablePreview = post.disablePreview !== false ? true : false;
  // ما طلبناه للمستخدم: لا معاينة رابط لمنشورات الأخبار أبداً (disablePreview = true لها دائماً).
  const showPreview = !disablePreview;
  const previewOpts = showPreview
    ? { is_disabled: false, prefer_large_media: true, show_above_text: true }
    : { is_disabled: true };

  async function sendTextChunk(htmlStr) {
    const raw = String(htmlStr || "").trim();
    if (!raw) return { ok: true, skipped: true };
    const plain = stripHtmlToPlain(raw);
    const safeHtml = plain.length <= 3900 ? raw : escapeHtml(plain.slice(0, 3800));

    let msgRes = await telegramApi("sendMessage", {
      chat_id: targetChat,
      text: safeHtml,
      parse_mode: "HTML",
      link_preview_options: previewOpts,
    });

    if (!msgRes.ok && !disablePreview) {
      msgRes = await telegramApi("sendMessage", {
        chat_id: targetChat,
        text: safeHtml,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      });
    }
    if (!msgRes.ok) {
      msgRes = await telegramApi("sendMessage", {
        chat_id: targetChat,
        text: plain.slice(0, 3900),
        link_preview_options: { is_disabled: true },
      });
    }
    return msgRes;
  }

  let messagesSent = 0;
  let lastPhotoError = "";
  let sentPhotoOk = false;
  let photoMessageId;

  if (post.imageUrl && stripHtmlToPlain(post.caption || "").length <= 1024) {
    const photoRes = await telegramApi("sendPhoto", {
      chat_id: targetChat,
      photo: post.imageUrl,
      caption: post.caption,
      parse_mode: "HTML",
    });
    if (photoRes.ok) {
      sentPhotoOk = true;
      photoMessageId = photoRes.data?.message_id;
      messagesSent = 1;
    } else {
      lastPhotoError = photoRes.description || "";
      console.log(`ℹ️ تعذّر إرسال الصورة (${lastPhotoError}) — سيتم إرسال المتن كاملاً كنص مرتب بدلاً منها.`);
    }
  }

  if (sentPhotoOk) {
    const photoExtras = Array.isArray(post.photoExtras) ? post.photoExtras : (Array.isArray(post.extraTexts) ? post.extraTexts : []);
    for (let i = 0; i < photoExtras.length; i++) {
      await sleepMs(700);
      const r = await sendTextChunk(photoExtras[i]);
      if (r.ok) messagesSent++;
      else console.log(`ℹ️ تنبيه: تعذّر إرسال جزء متابعة من المتن (${r.description || ""})`);
    }
    return { ok: true, method: "sendPhoto", messageId: photoMessageId, messagesSent };
  }

  const textExtras = Array.isArray(post.textExtras) ? post.textExtras : (Array.isArray(post.extraTexts) ? post.extraTexts : []);
  const msgRes = await sendTextChunk(post.text);
  if (!msgRes.ok) {
    const d = msgRes.description || "فشل غير معروف في sendMessage";
    return {
      ok: false,
      description: lastPhotoError ? `sendPhoto: ${lastPhotoError.slice(0, 120)} | sendMessage: ${d}` : d,
      status: msgRes.status || 0,
    };
  }
  messagesSent++;
  const firstMessageId = msgRes.data?.message_id;

  for (let i = 0; i < textExtras.length; i++) {
    await sleepMs(700);
    const r = await sendTextChunk(textExtras[i]);
    if (r.ok) messagesSent++;
    else console.log(`ℹ️ تنبيه: تعذّر إرسال جزء متابعة من النص (${r.description || ""})`);
  }

  return { ok: true, method: "sendMessage", messageId: firstMessageId, messagesSent };
}
