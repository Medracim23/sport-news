/**
 * جلب متن الخبر الكامل وكتابته مباشرة داخل منشورات قناة Sport News على تيليجرام (@SportNews2300).
 *
 * المبادئ الثابتة:
 * - لا نرسل القارئ إلى أي موقع خارجي: بلا «اقرأ التفاصيل»، بلا روابط مقالات، بلا ذكر لأسماء المواقع المصدر.
 * - لا نختلق متناً أبداً: المتن هو فقرات المقال الحقيقية المستخرجة من صفحة المقال بعد تنظيفها من الروابط،
 *   «اقرأ أيضاً»، التغريدات المضمنة، تذييلات الموقع، والبطاقات الجانبية أو السياسية المتسربة.
 * - الطرق المطبقة هنا مجرّبة فعلياً من خوادم GitHub Actions في ديسمبر 2026:
 *   • كووورة: فقرات <p> داخل <article>.
 *   • سكاي نيوز عربية: فقرات <p> داخل المدى الخارجي لـ <article> مع Set لإزالة تكرار الفقرات الناتج عن تداخل وسمَي <article>.
 *   • RT الرياضة: طريقة المرساة على <p> + التوقف الفوري عند «المصدر:» أو gap > 4000 أو تسرب سياسي، وتجاهل التغريدات وروابط t.co (لا نستخدم <article> في RT).
 */

import { decodeEntities, stripHtmlToPlain, normalizeArabic, titlesSimilar } from "./telegram-common.mjs";

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "ar,ar-DZ;q=0.9,ar;q=0.8",
};

/**
 * جلب نص صفحة بمهلة مضبوطة عبر AbortController + clearTimeout (تجنباً لتعليق Node مع AbortSignal.timeout وtext()).
 */
export async function fetchTextWithTimeout(url, timeoutMs = 15000, headers = BROWSER_HEADERS) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers,
      redirect: "follow",
      signal: ac.signal,
    });
    if (!res.ok) return { ok: false, status: res.status, text: "" };
    const text = await res.text();
    return { ok: true, status: res.status, text: String(text || "") };
  } catch {
    return { ok: false, status: 0, text: "" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * تنفيذ مهام متوازية بحد أقصى (pool) دون ضغط خوادم المواقع.
 */
export async function runPool(items, concurrency, worker) {
  const list = Array.from(items || []);
  const results = new Array(list.length);
  let idx = 0;
  const size = Math.max(1, Math.min(concurrency || 4, list.length || 1));
  const runners = Array.from({ length: size }, async () => {
    while (true) {
      const my = idx++;
      if (my >= list.length) break;
      results[my] = await worker(list[my], my);
    }
  });
  await Promise.all(runners);
  return results;
}

/* ───────────── تنظيف HTML وفقراته ───────────── */

const POLITICS_LEAK_RE =
  /أوكرانيا|اوكرانيا|زيلينسكي|الكونغرس|غزة|غزّة|فلسطين|إسرائيل|اسرائيل|ترامب|النووي|(?<![\u0621-\u064A])حماس(?![\u0621-\u064A])|حركة حماس|حزب الله|الحوثي|الحوثيين|البيت الأبيض|الكرملين|مجلس الأمن|مخطط أمني/;

const PROMO_OR_JUNK_RE =
  /اقرأ أيضا|اقرأ أيضاً|شاهد أيضا|شاهد أيضاً|مقالات ذات صلة|ناقش الموضوعات|اضغط هنا للتسجيل|اشترك في نشرتنا|تابعنا على|انضم إلى قناتنا|تتبع أحدث أخبار|The post[\s\S]*appeared first on/i;

// ذيل كووورة أسفل المقال يحتوي بطاقة تعريفية بالكاتب (سيرته الشخصية وموقع كووورة) تليها روابط مقالاته السابقة — هذا ليس متن الخبر.
const AUTHOR_BIO_TAIL_RE =
  /على موقع كووورة|صحفي متخصص في الكرة|بدأت رحلتي في عالم|نشرت خلال عملي في كووورة|تشكيلتي المفضلة عبر التاريخ|كتيبة كووورة|من بوابة جريدة التحرير|تمثل الصحافة والكتابة|حساباتي على منصات التواصل الاجتماعي/i;

// إشارات بداية بطاقة تعريف كاتب كووورة المتنوعة (تُطبّق فقط في نطاق كووورة ولا تمسّ مقالات سكاي أو RT):
const KOOORA_BIO_START_RE =
  /صحفي متخصص في الكرة|على موقع كووورة|بدأت رحلتي في عالم|بدأت رحلتي مع الكرة|نشرت خلال عملي في كووورة|كتيبة كووورة|تشكيلتي المفضلة عبر التاريخ|تمثل الصحافة والكتابة|أغوص في تغطية وتحليل|تنوعت تجربتي بين عدة مواقع|حساباتي على منصات التواصل الاجتماعي|بدأ شغفي بكرة القدم مبكر|ومع مرور السنوات وازدياد انجذابي لكرة القدم/;

function stripScriptsAndStyles(html) {
  return String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ");
}

function collectParagraphTags(html) {
  const out = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const rawInner = m[1];
    // النص الظاهر مع الحفاظ على أي روابط نصية لرصد التغريدات والروابط المدمجة
    const rawPlain = decodeEntities(rawInner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).trim();
    let text = stripHtmlToPlain(rawInner).replace(/\s+/g, " ").trim();
    // إزالة تذييلات المدونات المحقونة
    const marker = text.search(/The post .* appeared first on/i);
    if (marker >= 0) text = text.slice(0, marker).trim();
    // إزالة علامات اقتطاع مزعجة في منتصف/آخر الفقرة مثل […]
    text = text.replace(/\s*\[…\]\s*/g, " ").replace(/\s*…\s*$/g, ".").trim();
    let linkTextLen = 0;
    const aRe = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
    let am;
    while ((am = aRe.exec(rawInner)) !== null) {
      linkTextLen += stripHtmlToPlain(am[1]).length;
    }
    out.push({
      start: m.index,
      end: m.index + m[0].length,
      text,
      rawPlain,
      isLinkHeavy: linkTextLen > 0 && linkTextLen >= text.length * 0.8 && text.length < 220,
    });
  }
  return out;
}

const KEYWORD_STOPWORDS = new Set([
  "الدوري", "مباراة", "المباراة", "الفريق", "اللاعب", "لاعبين", "بطولة", "الجولة", "فريق", "لاعب", "اليوم", "على", "في", "من", "عن", "بعد", "قبل", "هذا", "هذه", "كرة", "قدم",
]);

function itemKeywords(item) {
  const norm = normalizeArabic(`${item?.title || ""} ${item?.summary || ""}`);
  const words = norm.split(/\s+/).filter((w) => w.length >= 4 && !KEYWORD_STOPWORDS.has(w));
  return [...new Set(words)];
}

function hasArabicBodyRatio(text) {
  const arabic = (text.match(/[\u0621-\u064A]/g) || []).length;
  const letters = (text.match(/[A-Za-z\u0621-\u064A]/g) || []).length || 1;
  return arabic >= 12 && arabic / letters >= 0.6;
}

function isCleanParagraph(p, minLen = 35, opts = {}) {
  const t = p.text || "";
  if (!opts.allowShort && t.length < minLen) return false;
  if (opts.allowShort && t.length < 12) return false;
  if (POLITICS_LEAK_RE.test(t) || POLITICS_LEAK_RE.test(p.rawPlain || "")) return false;
  if (PROMO_OR_JUNK_RE.test(t) || AUTHOR_BIO_TAIL_RE.test(t)) return false;
  if (/https?:\/\/|t\.co\/|bit\.ly\/|whatsapp\.com/i.test(p.rawPlain || "")) return false;
  // أسطر تُنسب لمصادر أو خدمات الإشارات
  if (/^\s*(?:المصدر|المصادر|source)\s*[:：\-]?\s*/i.test(t)) return false;
  // إعلانات القنوات والنشرات
  if (/تلغرام|تيليجرام|Telegram|تيك توك|إنستغرام/i.test(t) && t.length < 120) return false;
  if (!opts.skipTitleCheck && /^\s*(?:كووورة|سكاي نيوز|فرانس24)\s*[-–:|]/.test(t) && t.length < 130) return false;
  if (!hasArabicBodyRatio(t)) return false;
  // إن كان الفريق يذكر «رويترز» أو «وكالات» عادية فلا بأس، لكن لن نذكرها في ترويسة المنشور أصلاً.
  return true;
}

function outerArticleScope(cleanHtml) {
  const start = cleanHtml.search(/<article\b/i);
  const end = cleanHtml.toLowerCase().lastIndexOf("</article>");
  if (start >= 0 && end > start) return cleanHtml.slice(start, end + "</article>".length);
  // محاولة scope محتوى ووردبريس
  const wpMatch = cleanHtml.match(/<div\b[^>]*class="[^"]*(?:entry-content|td-post-content|post-content)[^"]*"[^>]*>([\s\S]*)<\/div>\s*<\/(?:article|section)>/i);
  if (wpMatch) return wpMatch[1];
  return cleanHtml;
}

function dedupAndClean(paras, opts = {}) {
  const seen = new Set();
  const kept = [];
  for (const p of paras) {
    if (!isCleanParagraph(p, opts.minLen ?? 35, opts)) continue;
    let t = p.text.trim();
    if (!t || seen.has(t)) continue;
    // تخطي فقرة تعيد صياغة العنوان حرفياً بشكل قصير
    if (opts.title && t.length < 170 && titlesSimilar(t, opts.title)) continue;
    seen.add(t);
    kept.push(t);
  }
  return capBody(kept);
}

function capBody(paras, maxChars = 10500, maxParas = 34) {
  const out = [];
  let total = 0;
  for (const t of paras) {
    if (out.length >= maxParas) break;
    if (total + t.length > maxChars && out.length >= 2) break;
    out.push(t);
    total += t.length;
  }
  return out;
}

/**
 * خطة التراجع العامة: البدء من أطول فقرة <p> حقيقية في الصفحة (وهي غالباً قلب المتن)
 * والتوسع حولها بفقرات متصلة نظيفة مع التوقف عند الفواصل الكبيرة أو «المصدر» أو التسرب السياسي.
 */
function longestParagraphBlockFallback(cleanHtml, item) {
  const all = collectParagraphTags(cleanHtml).filter((p) => p.text.length >= 35 && !p.isLinkHeavy);
  if (!all.length) return [];
  let best = 0;
  all.forEach((p, i) => {
    if (p.text.length > all[best].text.length) best = i;
  });
  if (all[best].text.length < 80) return [];

  const chosen = [all[best]];
  // التوسع للخلف
  for (let i = best - 1; i >= 0; i--) {
    const p = all[i];
    const prev = chosen[0];
    if (prev.start - p.end > 3500) break;
    if (/^\s*المصدر/.test(p.text)) break;
    if (POLITICS_LEAK_RE.test(p.text) || PROMO_OR_JUNK_RE.test(p.text)) break;
    if (isCleanParagraph(p, 40)) chosen.unshift(p);
    else if (p.text.length < 40) continue;
    else break;
  }
  // التوسع للأمام
  for (let i = best + 1; i < all.length; i++) {
    const p = all[i];
    const prev = chosen[chosen.length - 1];
    const gap = p.start - prev.end;
    if (gap > 4000) break;
    if (/^\s*المصدر/.test(p.text)) break;
    if (POLITICS_LEAK_RE.test(p.text)) break;
    if (PROMO_OR_JUNK_RE.test(p.text)) {
      if (chosen.length >= 2) break;
      continue;
    }
    if (/https?:\/\/|t\.co\//i.test(p.rawPlain)) continue;
    if (isCleanParagraph(p, 40)) chosen.push(p);
  }

  const seen = new Set();
  const result = [];
  for (const p of chosen) {
    const t = p.text.trim();
    if (seen.has(t)) continue;
    if (item?.title && t.length < 170 && titlesSimilar(t, item.title)) continue;
    seen.add(t);
    result.push(t);
  }
  return capBody(result);
}

/**
 * RT بالمرساة (الطريقة المجرّبة التي أعطت 6 فقرات عربية متصلة ودقيقة دون بطاقات السياسة).
 */
function extractRtByAnchor(cleanHtml, item) {
  const all = collectParagraphTags(cleanHtml);
  const keywords = itemKeywords(item);
  const normSummary = normalizeArabic(String(item?.summary || "")).slice(0, 25);

  let anchorIdx = -1;
  for (let i = 0; i < all.length; i++) {
    const p = all[i];
    if (p.text.length < 40) continue;
    const tNorm = normalizeArabic(p.text);
    const shared = keywords.filter((w) => tNorm.includes(w)).length;
    if (shared >= 2 || (normSummary.length >= 15 && tNorm.includes(normSummary))) {
      anchorIdx = i;
      break;
    }
  }

  const collected = [];
  if (anchorIdx >= 0) {
    for (let i = anchorIdx; i < all.length; i++) {
      const p = all[i];
      if (i > anchorIdx) {
        const gap = p.start - all[i - 1].end;
        if (gap > 4000) break;
      }
      if (/^\s*المصدر/.test(p.text)) break; // التوقف فوراً — ما بعده أخبار قديمة غير متعلقة!
      if (POLITICS_LEAK_RE.test(p.text)) break; // حماية من سحب أخبار أوكرانيا/غزة الجانبية
      if (PROMO_OR_JUNK_RE.test(p.text)) {
        if (collected.length >= 2) break;
        continue;
      }
      if (isCleanParagraph(p, 12, { allowShort: true })) {
        collected.push(p);
      }
    }
    // فحص ألا تكون الفقرات المجمعة خارج موضوع المقال (مثلاً مرساة خاطئة في خبر آخر)
    const bodyText = collected.map((p) => p.text).join(" ");
    const bodyNorm = normalizeArabic(bodyText);
    const shared = keywords.filter((w) => bodyNorm.includes(w)).length;
    if (collected.length >= 2 && (keywords.length === 0 || shared >= 1)) {
      return dedupAndClean(collected, { minLen: 12, allowShort: true, skipTitleCheck: true, title: item?.title });
    }
  }

  return longestParagraphBlockFallback(cleanHtml, item);
}

/**
 * يستخرج فقرات متن المقال الحقيقية من HTML الخاص به (حسب نطاقه).
 */
export function extractArticleParagraphs(html, item = {}) {
  const cleanHtml = stripScriptsAndStyles(html);
  if (!cleanHtml || cleanHtml.length < 200) return [];

  let host = "";
  try {
    host = new URL(item.link || "").hostname.toLowerCase();
  } catch {
    host = "";
  }

  // تجنّب نشر متن مقالات سياسية حتى لو مرّت فيه كلمة «كرة قدم»
  if (POLITICS_LEAK_RE.test(String(item.title || ""))) return [];

  if (host.includes("rt.com") || host.includes("rtarabic.com") || /RT الرياضة/.test(item.sourceName || "")) {
    return extractRtByAnchor(cleanHtml, item);
  }

  if (host.includes("kooora.com") || host.includes("footballco.com") || /كووورة/.test(item.sourceName || "")) {
    // بنية كووورة الحقيقية: متن الخبر يأتي قبل <div class="fco-without-article-body"> الذي يضم <section class="fco-author-bio"> (بطاقة تعريف الكاتب)
    // وأي روابط مقالات سابقة. نقصّ الصفحة عند بداية هذا الحاوي بعد إزالة بطاقة الكاتب من الأصل لضمان عدم ابتلاع outerArticleScope لها.
    let bodyHtml = cleanHtml.replace(
      /<section\b[^>]*class="[^"]*fco-author-bio[^"]*"[^>]*>[\s\S]*?<\/section>/gi,
      " "
    );
    const slotCut = bodyHtml.search(
      /class="[^"]*fco-without-article-body|class="[^"]*fco-end-of-article-slot|class="[^"]*fco-author-bio/i
    );
    if (slotCut > 0) bodyHtml = bodyHtml.slice(0, slotCut);

    const scope = outerArticleScope(bodyHtml);
    const allParas = collectParagraphTags(scope).filter((p) => !p.isLinkHeavy);
    // شبكة أمان نصية: نقطع المجموع عند أول سطر من بطاقة الكاتب التعريفية أسفل المقال حتى لا تتسلّل سيرته ولا تشكيلته المفضلة ولا حساباته
    const bioIdx = allParas.findIndex(
      (p) => KOOORA_BIO_START_RE.test(p.text) || AUTHOR_BIO_TAIL_RE.test(p.text)
    );
    const paras = bioIdx >= 0 ? allParas.slice(0, bioIdx) : allParas;
    const clean = dedupAndClean(paras, { minLen: 35, title: item.title });
    return clean.length >= 2 ? clean : longestParagraphBlockFallback(bodyHtml, item);
  }

  if (host.includes("skynewsarabia.com") || /سكاي نيوز/.test(item.sourceName || "")) {
    // سكاي فيها وسم <article> متداخل: outerArticleScope يأخذ من أول <article إلى آخر </article> وSet يزيل التكرار!
    const scope = outerArticleScope(cleanHtml);
    const paras = collectParagraphTags(scope);
    const clean = dedupAndClean(paras, { minLen: 30, title: item.title });
    return clean.length >= 2 ? clean : longestParagraphBlockFallback(cleanHtml, item);
  }

  // الصحف العامة (النهار، الشروق...) — WordPress مع فلاترنا الصارمة على المتن أيضاً
  const scope = outerArticleScope(cleanHtml);
  const clean = dedupAndClean(collectParagraphTags(scope), { minLen: 40, title: item.title });
  if (clean.length >= 2) return clean;
  return longestParagraphBlockFallback(cleanHtml, item);
}

/**
 * فحص جودة المتن المستخرج: لن ننشر «تفاصيل» وهمية إن لم يتوفر متن عربي حقيقي كافٍ.
 */
export function isSufficientBody(paragraphs) {
  if (!Array.isArray(paragraphs) || paragraphs.length < 2) return false;
  const totalChars = paragraphs.join("").length;
  if (totalChars < 220) return false;
  const joined = paragraphs.join(" ");
  if (POLITICS_LEAK_RE.test(joined)) return false;
  return true;
}

/**
 * استخراج og:image الحقيقية من صفحة المقال كصورة مرافقة للخبر (تُرفض الشعارات الصغيرة وملفات SVG).
 */
export function extractOgImage(html) {
  const s = String(html || "");
  const metas = s.match(/<meta\b[^>]*>/gi) || [];
  for (const m of metas) {
    if (!/property\s*=\s*["']og:image(?::secure_url)?["']/i.test(m) && !/name\s*=\s*["']og:image["']/i.test(m)) continue;
    const cm = m.match(/content\s*=\s*"([^"]+)"/i) || m.match(/content\s*=\s*'([^']+)'/i);
    if (!cm) continue;
    let u = decodeEntities(cm[1]).trim().replace(/^http:\/\//i, "https://");
    if (!u.startsWith("https://")) continue;
    if (/\.(svg|ico)(\?|$)/i.test(u) || /logo|favicon|site-icon|sna_logo/i.test(u)) continue;
    if (/\.gif(\?|$)/i.test(u)) continue;
    return u;
  }
  return "";
}

/**
 * جلب متن خبر من صفحته (مع إعادة المحاولة مرة واحدة لعطل شبكي مؤقت).
 */
export async function fetchArticleBody(item, options = {}) {
  if (options.fixturePages && Object.prototype.hasOwnProperty.call(options.fixturePages, item.link)) {
    const page = options.fixturePages[item.link];
    const html = typeof page === "string" ? page : page?.html || "";
    const ok = typeof page === "string" ? true : page?.ok !== false;
    const status = typeof page === "string" ? 200 : (page?.status || (ok ? 200 : 403));
    if (!ok || !html) return { ok: false, status, paragraphs: [], imageUrl: "", link: item.link };
    const paragraphs = extractArticleParagraphs(html, item);
    return { ok: isSufficientBody(paragraphs), status, paragraphs, imageUrl: extractOgImage(html), link: item.link };
  }

  // فرانس24 تُرجع صفحة مقالها 403 من GitHub؛ نحاول مرة واحدة سريعة وإن منعتنا لا نخترع متناً وننتقل لخبر آخر متاح!
  const timeoutMs = options.timeoutMs || 15000;
  let lastStatus = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetchTextWithTimeout(item.link, timeoutMs);
    lastStatus = res.status || 0;
    if (res.ok && res.text) {
      const paragraphs = extractArticleParagraphs(res.text, item);
      const imageUrl = extractOgImage(res.text);
      if (isSufficientBody(paragraphs)) {
        return { ok: true, status: res.status, paragraphs, imageUrl, link: item.link };
      }
      return { ok: false, status: res.status, reason: "insufficient-body", paragraphs, imageUrl, link: item.link };
    }
    if (res.status === 403 || res.status === 404 || res.status === 401) {
      return { ok: false, status: res.status, reason: "http-blocked", paragraphs: [], imageUrl: "", link: item.link };
    }
    if (attempt === 0) await new Promise((r) => setTimeout(r, 400));
  }
  return { ok: false, status: lastStatus, paragraphs: [], imageUrl: "", link: item.link };
}

/**
 * استخراج تصريحات حقيقية للاعبين/المدربين كما وردت في الفقرات الحقيقية للمقالات (بين أقواس التنصيص وبطول جملة كاملة).
 * لا نختلق تصريحاً ولا ننسبه لشخص نخمّنه: نأخذ الفقرة الأصلية كما كُتبت (فيها اسم المتكلم والفعل مثل «قال مبابي...»).
 */
export function extractStatementsFromParagraphs(paragraphs, item = {}) {
  const out = [];
  const seenLocal = new Set();
  for (const rawP of Array.isArray(paragraphs) ? paragraphs : []) {
    const p = String(rawP || "").replace(/\s+/g, " ").trim();
    if (p.length < 80 || p.length > 900) continue;
    if (POLITICS_LEAK_RE.test(p) || PROMO_OR_JUNK_RE.test(p)) continue;
    if (!/قال|صرّح|صرح|أكد|أضاف|أوضح|تحدث|عبّر|اعترف|أشار|نوّه|نوه/.test(p)) continue;

    const m = p.match(/«([^»]{45,520})»/) || p.match(/"([^"]{45,520})"/) || p.match(/“([^”]{45,520})”/);
    if (!m) continue;
    const quoteCore = m[1].trim();
    // التأكد من أن التصريح بالعربية وأنه جملة وليست مجرد اسم ملقب طويل
    if ((quoteCore.match(/[\u0621-\u064A]/g) || []).length < 30) continue;
    const key = normalizeArabic(quoteCore).slice(0, 140);
    if (!key || seenLocal.has(key)) continue;
    seenLocal.add(key);
    out.push({ quoteKey: key, text: p, sourceLink: item.canonicalLink || item.link || "" });
  }
  return out;
}
