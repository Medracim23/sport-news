#!/usr/bin/env node
/**
 * النشر التلقائي الدائم لقناة «Sport News» (@SportNews2300) — قناة أخبار ونتائج كرة القدم العالمية بلا توقف!
 * يعمل مجاناً عبر GitHub Actions ويراقب المصادر على مدار الساعة (كل 20 دقيقة في الجدولة، 24 ساعة طيلة السنة):
 *   • أخبار الكرة العالمية (أوروبا، أبطال أوروبا، مبابي، هالاند، صلاح، ريال مدريد، برشلونة...).
 *   • نتائج المباريات العالمية والعربية والأفريقية فور ورودها في المصادر بالعربية.
 *   • سوق الانتقالات (الميركاتو) والصفقات والعقود الرسمية أولاً بأول.
 *   • مع نبضات من الكرة الجزائرية والأفريقية الحقيقية بنسبة متوازنة بلا طغيان محلي.
 *
 * ضمانات الجودة:
 * - لا سقف يومياً يوقف الأخبار: كل دورة تنشر ما تراكم من أخبار جديدة حقيقية (حتى عدة منشورات في الجولة مع فاصل زمني قصير).
 * - لا يخترع مباراة ولا نتيجة ولا ساعة، ولا يملأ القناة بقوالب فارغة: إن لم يوجد خبر جديد ينتظر الدورة القادمة بهدوء.
 * - لا ينشر السياسة أو «مخطط أمني» أو الوفيات والحوادث أو كرة اليد أو الملاكمة، ولا يقبل عناوين غير عربية.
 * - يتذكر الروابط والعناوين التي أُرسلت فلا يكرر نفس الخبر حتى لو نشرته أكثر من صحيفة.
 * - تظل النصائح (mode=tip) ومقالات الموقع (mode=article) متاحة يدوياً فقط، ولا تنافس الأخبار في الجدولة المستمرة.
 *
 * الاستخدام:
 *   node scripts/telegram-autopost.mjs                       # يشغّل نهر الأخبار الآن (وضع auto)
 *   node scripts/telegram-autopost.mjs --mode=news           # ينشر دفعة أخبار كرة قدم جديدة الآن
 *   node scripts/telegram-autopost.mjs --mode=news --max-news=5 # ينشر حتى 5 أخبار جديدة في الجولة
 *   node scripts/telegram-autopost.mjs --mode=tip            # نصيحة تطوير مهارات يدوية
 *   node scripts/telegram-autopost.mjs --mode=article        # مقال من موقع المدرج يدوياً
 *   node scripts/telegram-autopost.mjs --article=my-slug     # إرسال مقال محدد فوراً
 *   node scripts/telegram-autopost.mjs --dry-run             # معاينة دون إرسال ودون تغيير الذاكرة
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_CHAT_ID,
  DEFAULT_SITE_URL,
  HARD_FOOTBALL_RE,
  classifyFootballItem,
  composeArticlePost,
  composeNewsPost,
  composeTipPost,
  loadSiteArticles,
  parseRssFeed,
  publishPost,
  titleKeywords,
  titlesSimilar,
} from "./lib/telegram-common.mjs";

/* ───────────── الإعدادات العامة القابلة للتعديل بسهولة ───────────── */

// مصادر كرة قدم عربية متخصصة ومجرّبة حياً (كووورة، سكاي نيوز رياضة، RT الرياضة، فرانس24) + مصدران جزائريان مفلتران بصرامة للكرة فقط.
// ملاحظة للاختبارات المحلية: RSS_FIXTURE_DIR يقرأ الملفات feed-1.xml .. feed-N.xml بنفس ترتيب هذا المصفوفة.
export const RSS_SOURCES = [
  { url: "https://feeds.footballco.com/kooora/feed/6p5bsxot7te8yick", source: "كووورة", kind: "football" },
  { url: "https://www.skynewsarabia.com/web/rss/sport.xml", source: "سكاي نيوز عربية", kind: "football" },
  { url: "https://arabic.rt.com/rss/sport/", source: "RT الرياضة", kind: "football" },
  { url: "https://www.france24.com/ar/sport/rss", source: "فرانس24", kind: "football" },
  { url: "https://www.ennaharonline.com/feed/", source: "النهار أونلاين", kind: "general" },
  { url: "https://www.echoroukonline.com/feed/", source: "الشروق أونلاين", kind: "general" },
];

const DAY_MS = 24 * 60 * 60 * 1000;
export const NEWS_MAX_AGE_HOURS = 12; // أخبار الساعات الأخيرة فقط (لا نشر لأخبار أمس القديمة وكأنها عاجلة!)
export const NEWS_MEMORY_DAYS = 14; // تذكر الروابط المنشورة 14 يوماً يكفي جداً لمنع أي تكرار في قناة أخبار
const MAX_TITLES_MEMORY = 2500; // ذاكرة عناوين واسعة تكفي لشهور من الأخبار اليومية دون تكرار
export const DEFAULT_AUTO_NEWS_PER_RUN = 5; // حتى 5 أخبار جديدة في كل جولة مجدولة كل 20 دقيقة (حسب المتوفر فعلياً)
export const DEFAULT_MANUAL_NEWS_PER_RUN = 3; // حتى 3 أخبار جديدة عند تشغيل mode=news يدوياً ما لم يُحدد العدد
export const NEWS_POST_GAP_MS = 30 * 1000; // فاصل 30 ثانية بين منشور وآخر داخل الدفعة الواحدة حتى يظهر كل خبر بوضوح
export const EVERGREEN_COOLDOWN_DAYS = 21; // المقالات الدائمة تُعاد مشاركتها كل 21 يوماً فقط على الأكثر
export const RECENT_ARTICLE_WINDOW_MS = 40 * 60 * 60 * 1000; // المقالات الإخبارية ومواعيد المباريات تُشارك فقط خلال 40 ساعة من نشرها على الموقع

/* ───────────── إدارة ملف الذاكرة (state) ───────────── */

export function defaultState() {
  return {
    version: 1,
    sentNews: {},
    sentNewsTitles: [],
    articleSentAt: {},
    tipSentAt: {},
    lastArticleCategory: "",
    lastRunAt: null,
  };
}

export function loadState(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return defaultState();
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const base = defaultState();
    if (!raw || typeof raw !== "object") return base;
    return {
      version: 1,
      sentNews: raw.sentNews && typeof raw.sentNews === "object" ? raw.sentNews : {},
      sentNewsTitles: Array.isArray(raw.sentNewsTitles) ? raw.sentNewsTitles.filter((x) => x && x.title) : [],
      articleSentAt: raw.articleSentAt && typeof raw.articleSentAt === "object" ? raw.articleSentAt : {},
      tipSentAt: raw.tipSentAt && typeof raw.tipSentAt === "object" ? raw.tipSentAt : {},
      lastArticleCategory: typeof raw.lastArticleCategory === "string" ? raw.lastArticleCategory : "",
      lastRunAt: raw.lastRunAt || null,
    };
  } catch (err) {
    console.log(`تنبيه: تعذّر قراءة ملف الذاكرة القديم (${err.message}) — سنبدأ بذاكرة نظيفة دون خطأ.`);
    return defaultState();
  }
}

export function pruneState(state, nowMs) {
  const cutoff = nowMs - NEWS_MEMORY_DAYS * DAY_MS;
  for (const [link, ts] of Object.entries(state.sentNews)) {
    if (!Number.isFinite(Number(ts)) || Number(ts) < cutoff) delete state.sentNews[link];
  }
  state.sentNewsTitles = state.sentNewsTitles
    .filter((e) => Number(e.ts) >= cutoff)
    .slice(-MAX_TITLES_MEMORY);

  // الاحتفاظ بأقدم تاريخ لكل مقال فقط لتخفيف الحجم
  const cleanMap = (obj) => {
    const out = {};
    for (const [k, v] of Object.entries(obj || {})) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) out[k] = n;
    }
    return out;
  };
  state.articleSentAt = cleanMap(state.articleSentAt);
  state.tipSentAt = cleanMap(state.tipSentAt);
  return state;
}

export function saveState(filePath, state) {
  if (!filePath) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2), "utf8");
}

/* ───────────── جلب الأخبار من المصادر ───────────── */

export async function fetchAllRssItems(sources = RSS_SOURCES, options = {}) {
  const fixtureDir = options.fixtureDir ?? process.env.RSS_FIXTURE_DIR ?? "";
  const results = [];
  const statsMap = new Map(sources.map((s) => [s.source, 0]));
  const failedSources = new Set();

  await Promise.all(
    sources.map(async (src, index) => {
      try {
        let xml = "";
        if (fixtureDir) {
          const fp = path.join(fixtureDir, `feed-${index + 1}.xml`);
          if (!fs.existsSync(fp)) {
            throw new Error(`ملف تجربة محلي غير موجود (${path.basename(fp)})`);
          }
          xml = fs.readFileSync(fp, "utf8");
        } else {
          const res = await fetch(src.url, {
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
              Accept: "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5",
              "Accept-Language": "ar-DZ,ar;q=0.9",
            },
            signal: AbortSignal.timeout(22000),
            redirect: "follow",
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          xml = await res.text();
          // حماية من صفحات الحماية HTML أو صفحات أخطاء تتظاهر بأنها RSS
          if (!/<item[\s>]/i.test(xml) && !/<entry[\s>]/i.test(xml)) {
            throw new Error("الصفحة المستلمة ليست تغذية RSS صالحة (قد تكون صفحة تحقق أو خطأ)");
          }
        }

        const parsed = parseRssFeed(xml, src.source);
        for (const item of parsed) {
          results.push({ ...item, sourceName: src.source, feedUrl: src.url, sourceKind: src.kind || "football" });
        }
        statsMap.set(src.source, parsed.length);
        console.log(`تمت قراءة ${parsed.length} خبراً من «${src.source}».`);
      } catch (err) {
        failedSources.add(src.source);
        console.log(`تنبيه (لا يوقف العمل): تعذّر جلب تغذية «${src.source}» — ${err.message}.`);
      }
    })
  );

  results.feedStats = [...sources.map((s) => `${s.source}:${statsMap.get(s.source) ?? 0}${failedSources.has(s.source) ? "!" : ""}`)];
  return results;
}

// في الصحف العامة (النهار والشروق) نشترط كلمة كروية صريحة في العنوان نفسه حتى لا تتسرب أخبار بلدية أو تبرعات أو مواضيع عامة
const GENERAL_SOURCE_DOMAINS_RE = /ennaharonline\.com|echoroukonline\.com/i;
const EXPLICIT_NON_FOOTBALL_TITLE_RE = /الفورمولا|سباق السيارات|التنس|مضرب|كرة اليد|كرة السلة|الملاكمة|كرة الطائرة|السباحة/;

const RESULT_HEADLINE_RE = /هزم|يسقط|سقط|تعادل|سحق|اكتسح|يفوز|فاز|ثنائ|ثلاثي|رباعي|خماسي/;
const GENERIC_MATCH_TOKENS = new Set(["دوري", "الدوري", "روشن", "كاس", "بطوله", "مباراه", "مباريات"]);

function isResultHeadline(title) {
  return RESULT_HEADLINE_RE.test(title) || /\d+\s*[-–:]\s*\d+/.test(title);
}

/**
 * يمنع تكرار الخبر نفسه: إما بتشابه الصياغة، أو خبران عن «نتيجة نفس المباراة» صدرا من مصدرين بعناوين مختلفة.
 */
export function newsStoriesOverlap(titleA, titleB) {
  if (titlesSimilar(titleA, titleB)) return true;
  if (isResultHeadline(titleA) && isResultHeadline(titleB)) {
    const a = titleKeywords(titleA);
    const b = titleKeywords(titleB);
    let specificCommon = 0;
    for (const w of a) {
      if (b.has(w) && !GENERIC_MATCH_TOKENS.has(w)) specificCommon++;
    }
    return specificCommon >= 3;
  }
  return false;
}

export function getEligibleNews(rawItems, state, nowMs) {
  const eligible = [];

  for (const item of rawItems) {
    if (!Number.isFinite(item.timestamp)) continue; // لا ننشر خبراً بلا تاريخ نشر واضح

    const ageMs = nowMs - item.timestamp;
    // أخبار طازجة فقط (آخر 12 ساعة) ولا تواريخ مستقبلية مشوشة (مسموح تفاوت ساعات قليل لفرق التوقيت)
    if (ageMs > NEWS_MAX_AGE_HOURS * 60 * 60 * 1000 || ageMs < -3 * 60 * 60 * 1000) continue;

    if (state.sentNews[item.canonicalLink] || state.sentNews[item.link]) continue;

    if (GENERAL_SOURCE_DOMAINS_RE.test(`${item.feedUrl || ""} ${item.link || ""}`)) {
      if (!HARD_FOOTBALL_RE.test(item.title)) continue; // الصحف العامة لا يُقبل منها إلا عنوان فيه دليل كروي صريح (ليس مجرد إشارة في الملخص)
    }
    if (EXPLICIT_NON_FOOTBALL_TITLE_RE.test(item.title) && !/كرة قدم|كرة القدم/.test(item.title)) continue;

    const cls = classifyFootballItem(item);
    if (!cls.ok) continue;

    // تجنّب نفس الخبر الذي أُرسل من قبل بصياغة أخرى (نركز على آخر 500 خبر للفحص المعمق للنتائج ليبقى التشغيل سريعاً)
    const recentTitles = state.sentNewsTitles.slice(-500);
    if (recentTitles.some((entry) => titlesSimilar(entry.title, item.title))) continue;
    if (isResultHeadline(item.title) && recentTitles.some((entry) => newsStoriesOverlap(entry.title, item.title))) continue;

    eligible.push({
      ...item,
      bucket: cls.bucket,
      scope: cls.scope,
      priority: cls.score,
    });
  }

  // نرتّب أولاً بحسب أهمية الخبر ثم حداثته، ومن ثم نستبعد المكرر — حتى يفوز دائماً التلخيص الأفضل بغض النظر عن ترتيب وصول التغذية
  eligible.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.timestamp - a.timestamp;
  });

  const kept = [];
  for (const item of eligible) {
    if (kept.some((c) => newsStoriesOverlap(c.title, item.title))) continue;
    kept.push(item);
  }
  return kept;
}

/* ───────────── اختيار نصيحة تطوير المهارات ───────────── */

export function loadTips(tipsPath = path.resolve(process.cwd(), "content", "telegram-tips.json")) {
  if (!fs.existsSync(tipsPath)) return [];
  const raw = JSON.parse(fs.readFileSync(tipsPath, "utf8"));
  return Array.isArray(raw) ? raw.filter((t) => t && t.id && t.title && t.body) : [];
}

export function pickTip(tips, state) {
  if (!tips.length) return null;
  const unused = tips.filter((t) => !(t.id in state.tipSentAt));
  if (unused.length > 0) return unused[0];
  // كل النصائح استُخدمت سابقاً: نختار الأقدم زمنياً حتى تكون الدورة عادلة جداً
  return [...tips].sort((a, b) => (state.tipSentAt[a.id] || 0) - (state.tipSentAt[b.id] || 0))[0];
}

/* ───────────── اختيار مقال من موقع «المدرج» ───────────── */

export function getEligibleArticles(articles, state, nowMs) {
  return articles
    .filter((a) => !a.draft && a.title)
    .filter((a) => {
      const everSent = a.slug in state.articleSentAt;
      const lastSent = everSent ? Number(state.articleSentAt[a.slug]) : 0;
      if (a.evergreen) {
        return !everSent || nowMs - lastSent >= EVERGREEN_COOLDOWN_DAYS * DAY_MS;
      }
      // المقالات المرتبطة بيوم محدد (مثل معاينة مباراة غد) لا تُعاد بعد فوات الموعد
      const articleMs = Date.parse(a.date || "");
      if (!Number.isFinite(articleMs)) return false;
      const isFreshWindow = nowMs - articleMs <= RECENT_ARTICLE_WINDOW_MS && articleMs <= nowMs + DAY_MS;
      return isFreshWindow && !everSent;
    })
    .map((a) => {
      const everSent = a.slug in state.articleSentAt;
      const lastSent = everSent ? Number(state.articleSentAt[a.slug]) : 0;
      const articleMs = Date.parse(a.date || "") || nowMs;
      let score = 0;
      if (!everSent) score += 100000; // الأولوية للمقالات التي لم تُرسل من قبل
      score += (nowMs - lastSent) / DAY_MS * 100; // كلما طال غيابها زاد نصيبها
      score += Math.max(0, 50 - ((nowMs - articleMs) / DAY_MS) * 5);
      if (state.lastArticleCategory === a.category) score -= 250;
      return { article: a, score };
    })
    .sort((x, y) => y.score - x.score)
    .map((s) => s.article);
}

/* ───────────── أدوات وقت ووضع الاختيار ───────────── */

export function getAlgiersHour(nowMs) {
  try {
    const s = new Intl.DateTimeFormat("en-US", {
      timeZone: "Africa/Algiers",
      hour: "numeric",
      hour12: false,
    }).format(new Date(nowMs));
    return Number(s) % 24;
  } catch {
    return (new Date(nowMs).getUTCHours() + 1) % 24;
  }
}

export function preferredOrderForHour() {
  // في كل ساعات اليوم وليلاً ونهاراً الأولوية والعمل الدائم هو نشر أخبار ونتائج الكرة (بلا مهام بديلة تسرق موعد الأخبار)
  return ["news"];
}

export function resolveSlugInput(input) {
  let s = String(input || "").trim();
  if (!s) return "";
  s = s.replace(/^.*content\/articles\//, "");
  s = s.replace(/\.md$/, "");
  return s.trim();
}

/* ───────────── تنفيذ النشر لنوع معين ───────────── */

async function attemptType(type, ctx) {
  const { state, nowMs, siteUrl, chatId, dryRun, persist } = ctx;

  if (type === "news") {
    const rawItems = ctx.rssItems ?? (await fetchAllRssItems());
    const maxCount = Math.max(1, Math.min(15, Number(ctx.maxNews) || DEFAULT_MANUAL_NEWS_PER_RUN));
    const gapMs = dryRun ? 0 : (ctx.newsGapMs ?? NEWS_POST_GAP_MS);
    const failedLinks = new Set();
    const failedDetails = [];
    const batchLinks = new Set(); // يمنع تكرار العنصر نفسه داخل الجولة حتى في وضع المعاينة (dryRun)
    const batchTitles = [];
    const published = [];

    for (let i = 0; i < maxCount; i++) {
      const candidates = getEligibleNews(rawItems, state, nowMs).filter(
        (c) =>
          !failedLinks.has(c.canonicalLink) &&
          !batchLinks.has(c.canonicalLink) &&
          !batchTitles.some((t) => newsStoriesOverlap(t, c.title))
      );
      if (candidates.length === 0) break;

      if (i > 0 && published.length > 0 && gapMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, gapMs));
      }

      const chosen = candidates[0];
      const post = composeNewsPost(chosen);
      console.log(`المرشح للنشر (${i + 1}/${maxCount} — أولوية ${chosen.priority} — ${chosen.bucket} — ${chosen.sourceName}): ${chosen.title}`);
      const res = await publishPost(post, { chatId, dryRun });
      if (!res.ok) {
        failedLinks.add(chosen.canonicalLink);
        failedDetails.push(`${chosen.title.slice(0, 45)}: ${res.description || "سبب غير معروف"}`);
        console.error(`تعذّر إرسال خبر «${chosen.title}»: ${res.description}`);
        if (/chat not found|bot is not a member|Forbidden|bot was blocked|401|Unauthorized/i.test(res.description || "")) {
          // البوت غير موجود كمشرف بالقناة الآن (مثلاً أُزيل من الإشراف): لا نُظهر X أحمر مخيف للمستخدم،
          // ولا نسجّل الأخبار غير المرسلة في الذاكرة — وعند إعادته للإشراف تُنشر الأخبار الجديدة تلقائياً في أول جولة!
          return {
            ok: true,
            type: "none",
            blockedReason: res.description,
            feedStats: Array.isArray(rawItems.feedStats) ? rawItems.feedStats : [],
            items: published,
            count: published.length,
            title: published[0]?.title || "",
            previewText: published[0]?.previewText || "",
          };
        }
        continue;
      }

      console.log(
        dryRun
          ? `معاينة (لم يُرسل فعلياً): ${chosen.title}`
          : `تم النشر بنجاح (${res.method} #${res.messageId || ""}): ${chosen.title}`
      );
      batchLinks.add(chosen.canonicalLink);
      batchTitles.push(chosen.title);
      published.push({
        title: chosen.title,
        bucket: chosen.bucket,
        sourceName: chosen.sourceName,
        link: chosen.link,
        messageId: res.messageId || null,
        method: res.method,
        previewText: post.text,
        imageUrl: post.imageUrl || "",
      });

      if (!dryRun) {
        state.sentNews[chosen.canonicalLink] = nowMs;
        state.sentNewsTitles.push({ title: chosen.title, ts: nowMs });
        state.lastRunAt = new Date(nowMs).toISOString();
        persist();
      }
    }

    if (published.length === 0) {
      if (failedDetails.length > 0) {
        return {
          ok: false,
          type: "news",
          error: failedDetails.slice(0, 3).join(" // ").slice(0, 450),
          failedDetails,
          feedStats: Array.isArray(rawItems.feedStats) ? rawItems.feedStats : [],
          items: [],
          count: 0,
          title: "",
          previewText: "",
        };
      }
      return {
        ok: true,
        type: "none",
        feedStats: Array.isArray(rawItems.feedStats) ? rawItems.feedStats : [],
        items: [],
        count: 0,
      };
    }

    return {
      ok: true,
      type: "news",
      count: published.length,
      feedStats: Array.isArray(rawItems.feedStats) ? rawItems.feedStats : [],
      items: published,
      title: published[0].title,
      previewText: published[0].previewText,
      imageUrl: published[0].imageUrl || "",
    };
  }

  if (type === "tip") {
    const tips = ctx.tips ?? loadTips();
    const tip = pickTip(tips, state);
    if (!tip) {
      console.log("مكتبة النصائح فارغة.");
      return null;
    }
    const post = composeTipPost(tip, siteUrl);
    console.log(`المرشح للنشر (تطوير مهارات — ${tip.id}): ${tip.title}`);
    const res = await publishPost(post, { chatId, dryRun });
    if (!res.ok) {
      console.error(`تعذّر إرسال النصيحة «${tip.title}»: ${res.description}`);
      return { ok: false, error: res.description };
    }
    console.log(dryRun ? `معاينة (لم يُرسل فعلياً):\n${post.caption}` : `تم النشر بنجاح (${res.method}): ${tip.title}`);
    if (!dryRun) {
      state.tipSentAt[tip.id] = nowMs;
      state.lastRunAt = new Date(nowMs).toISOString();
      persist();
    }
    return { ok: true, type: "tip", title: tip.title, previewText: post.text, imageUrl: post.imageUrl || "" };
  }

  if (type === "article") {
    const articles = ctx.articles ?? loadSiteArticles();
    let candidates = getEligibleArticles(articles, state, nowMs);
    if (ctx.forceSlug) {
      candidates = articles.filter((a) => a.slug === ctx.forceSlug && !a.draft);
    }
    if (candidates.length === 0) {
      console.log("لا توجد مقالات مؤهلة للمشاركة الآن (الكل منشور حديثاً أو خارج نافذته الزمنية).");
      return null;
    }
    const chosen = candidates[0];
    const post = composeArticlePost(chosen, siteUrl);
    console.log(`المرشح للنشر (مقال الموقع — ${chosen.slug}): ${chosen.title}`);
    const res = await publishPost(post, { chatId, dryRun });
    if (!res.ok) {
      console.error(`تعذّر إرسال مقال «${chosen.title}»: ${res.description}`);
      return { ok: false, error: res.description };
    }
    console.log(dryRun ? `معاينة (لم يُرسل فعلياً):\n${post.caption}` : `تم النشر بنجاح (${res.method}): ${chosen.title}`);
    if (!dryRun) {
      state.articleSentAt[chosen.slug] = nowMs;
      state.lastArticleCategory = chosen.category;
      state.lastRunAt = new Date(nowMs).toISOString();
      persist();
    }
    return { ok: true, type: "article", title: chosen.title, previewText: post.text, imageUrl: post.imageUrl || "" };
  }

  return null;
}

/* ───────────── نقطة التشغيل الرئيسية ───────────── */

export async function runAutopost(options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const dryRun = options.dryRun ?? process.env.DRY_RUN === "true";
  const stateFile = options.stateFile ?? process.env.STATE_FILE ?? path.resolve(process.cwd(), ".cache", "telegram-state.json");
  const siteUrl = (options.siteUrl ?? process.env.SITE_URL ?? DEFAULT_SITE_URL).trim().replace(/\/+$/, "") || DEFAULT_SITE_URL;
  const chatId = (options.chatId ?? process.env.TELEGRAM_CHAT_ID ?? DEFAULT_CHAT_ID).trim() || DEFAULT_CHAT_ID;
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();

  if (!dryRun && !token) {
    throw new Error(
      "لم يتم العثور على TELEGRAM_BOT_TOKEN. أضف التوكن السري في GitHub: Settings → Secrets and variables → Actions باسم TELEGRAM_BOT_TOKEN (ولا تضعه في الكود أو الدردشة)."
    );
  }

  const state = options.state ? structuredClone(options.state) : loadState(stateFile);
  pruneState(state, nowMs);
  const persist = () => {
    if (!dryRun && !options.skipSave) saveState(stateFile, state);
  };

  const forceSlug = resolveSlugInput(options.articleSlug || "");
  const mode = (options.mode || "auto").trim();
  const maxNewsRaw = Number(options.maxNews ?? (mode === "auto" ? DEFAULT_AUTO_NEWS_PER_RUN : DEFAULT_MANUAL_NEWS_PER_RUN));
  const maxNews = Number.isFinite(maxNewsRaw) ? Math.max(1, Math.min(15, maxNewsRaw)) : DEFAULT_MANUAL_NEWS_PER_RUN;
  let order = [];
  if (forceSlug) {
    order = ["article"];
  } else if (mode === "tip" || mode === "article") {
    // الوضع اليدوي الصريح ينفذ ما طُلب منه فقط
    order = [mode];
  } else {
    // auto وnews: أخبار ونتائج كرة القدم فقط ودائماً، ولا تحويل إلى نصائح أو مقالات!
    order = ["news"];
  }

  // تجهيز تغذيات الأخبار مرة واحدة فقط عند الحاجة الفعلية
  let rssItemsCache = options.rssItems ?? null;
  const ctx = {
    state,
    nowMs,
    siteUrl,
    chatId,
    dryRun,
    persist,
    forceSlug,
    maxNews,
    newsGapMs: options.newsGapMs,
    tips: options.tips ?? loadTips(),
    articles: options.articles ?? loadSiteArticles(),
    get rssItems() {
      return rssItemsCache;
    },
  };

  for (const type of order) {
    if (type === "news" && !rssItemsCache) {
      rssItemsCache = await fetchAllRssItems();
    }
    const res = await attemptType(type, ctx);
    if (res) return res;
  }

  console.log("لم يُنشر شيء هذه الدورة لعدم توفر محتوى جديد مؤهل — القناة بقيت مرتبة وبلا تكرار.");
  return { ok: true, type: "none" };
}

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") out.dryRun = true;
    else if (arg.startsWith("--mode=")) out.mode = arg.slice(7);
    else if (arg === "--mode") out.mode = argv[++i] || "auto";
    else if (arg.startsWith("--article=")) out.articleSlug = arg.slice(10);
    else if (arg === "--article") out.articleSlug = argv[++i] || "";
    else if (arg.startsWith("--max-news=")) out.maxNews = Number(arg.slice(11)) || undefined;
    else if (arg === "--max-news") out.maxNews = Number(argv[++i]) || undefined;
  }
  return out;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

const SUMMARY_TYPE_NAMES = {
  news: "أخبار ونتائج الكرة العالمية",
  tip: "تطوير مهارات اللاعب",
  article: "مقال من موقع المدرج",
};

function reportRunToGithub(res, dryRun) {
  const isDry = dryRun || (res && res.dryRun);
  const items = Array.isArray(res?.items) && res.items.length ? res.items : (res && res.type && res.type !== "none" && res.title ? [res] : []);

  if (process.env.GITHUB_STEP_SUMMARY && res) {
    const lines = [];
    if (Array.isArray(res.feedStats) && res.feedStats.length) {
      lines.push(`**حالة المصادر (عدد عناصر التغذية المقروءة):** ${res.feedStats.join(" • ")}`);
      lines.push("");
    }
    if (!res.ok) {
      lines.push(`## ⚠️ تعذّر نشر المنشور`);
      lines.push("");
      lines.push(`سبب الرفض: ${String(res.error || "غير معروف").replace(/`/g, "'")}`);
      if (Array.isArray(res.failedDetails)) {
        for (const fd of res.failedDetails.slice(0, 8)) lines.push(`- ${fd}`);
      }
    } else if (res.type === "none" || items.length === 0) {
      lines.push(`## ℹ️ لا توجد أخبار كرة قدم جديدة غير منشورة في هذه الجولة — البوت يواصل المراقبة تلقائياً في الجولة القادمة.`);
    } else {
      lines.push(
        isDry
          ? `## 🧪 تجربة آمنة ناجحة — هذه ${items.length} أخبار ستنزل في قناتك (لم يُرسل أي شيء الآن)`
          : `## ✅ نزل ${items.length === 1 ? "منشور جديد" : `${items.length} منشورات جديدة`} في قناة Sport News بنجاح!`
      );
      lines.push("");
      lines.push(`**القسم:** ${SUMMARY_TYPE_NAMES[res.type] || res.type}`);
      items.forEach((it, idx) => {
        lines.push("");
        lines.push("---");
        lines.push("");
        if (it.sourceName) lines.push(`**${idx + 1}. المصدر:** ${it.sourceName}`);
        lines.push(String(it.previewText || it.title).replace(/<\/?b>/g, "**"));
      });
    }
    try {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n", "utf8");
    } catch {}
  }

  // نُصدر تنبيهاً لكل خبر (حتى 10 لسقف GitHub للإشعارات) حتى يسهل قراءة العناوين من تفاصيل التشغيل
  const label = SUMMARY_TYPE_NAMES[res?.type] || res?.type || "أخبار";
  if (res?.blockedReason) {
    console.log(
      "::notice title=تنبيه صلاحية البوت في القناة (الجدولة تعمل تلقائياً)::البوت الآن ليس عضواً/مشرفاً في القناة حسب تيليجرام. أعد إضافة البوت مشرفاً مع صلاحية نشر الرسائل، وستُنشر الأخبار الجديدة تلقائياً في الجولة القادمة بلا أي تدخل إضافي. لن يتكرر أي خبر."
    );
  }
  if (res && !res.ok) {
    const errSafe = String(res.error || "سبب غير معروف").replace(/[\r\n]+/g, " ").replace(/::/g, ": ").slice(0, 450);
    console.log(`::warning title=سبب فشل الإرسال في تيليجرام::${errSafe}`);
  }
  if (Array.isArray(res?.feedStats) && res.feedStats.length) {
    console.log(`::notice title=قراءة المصادر الآن::${res.feedStats.join(" • ")}`);
  }
  for (const it of items.slice(0, 10)) {
    if (!it.title) continue;
    const safeTitle = String(it.title).replace(/[\r\n]+/g, " ").replace(/::/g, ": ").slice(0, 180);
    console.log(`::notice title=${isDry ? "المعاينة جاهزة" : "نُشر في القناة"}::[${label}] ${safeTitle}`);
  }
}

if (invokedDirectly) {
  const cli = parseCliArgs(process.argv.slice(2));
  runAutopost(cli).then(
    (res) => {
      reportRunToGithub(res, cli.dryRun);
      process.exit(res && res.ok ? 0 : 1);
    },
    (err) => {
      const msg = String(err?.message || err || "خطأ غير معروف").replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[مخفي]");
      console.error(`❌ خطأ: ${msg}`);
      console.log(`::warning title=خطأ برمجي في البوت::${msg.replace(/[\r\n]+/g, " ").slice(0, 450)}`);
      process.exit(1);
    }
  );
}
