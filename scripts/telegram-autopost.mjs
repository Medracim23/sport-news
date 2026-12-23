#!/usr/bin/env node
/**
 * النشر التلقائي الدائم لقناة «Sport News» (@SportNews2300) — قناة أخبار ونتائج كرة القدم العالمية بلا توقف!
 * يعمل مجاناً عبر GitHub Actions ويراقب المصادر على مدار الساعة حسب جدولة المشغّل:
 *   • أخبار الكرة العالمية (أوروبا، أبطال أوروبا، مبابي، هالاند، صلاح، ريال مدريد، برشلونة...).
 *   • نتائج المباريات العالمية والعربية والأفريقية فور ورودها في المصادر بالعربية.
 *   • سوق الانتقالات (الميركاتو) والصفقات والعقود الرسمية أولاً بأول.
 *   • مع نبضات من الكرة الجزائرية والأفريقية الحقيقية بنسبة متوازنة بلا طغيان محلي.
 *
 * ضمانات الجودة:
 * - في auto: خبر واحد لكل جولة مع استمرار الجدولة المنتظمة؛ الأوضاع اليدوية تحتفظ بصلاحياتها.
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
  composeStatementPost,
  composeTipPost,
  loadSiteArticles,
  parseRssFeed,
  publishPost,
  titleKeywords,
  titlesSimilar,
} from "./lib/telegram-common.mjs";

import {
  fetchArticleBody,
  isSufficientBody,
  extractStatementsFromParagraphs,
  runPool,
} from "./lib/article-body.mjs";

import {
  fetchScoreboardsForNow,
  fetchMatchSummaries,
  extractLineupForSide,
  composeLineupText,
  parseKeyEvents,
  parseCommentaryEvents,
  composeMatchDigestText,
  composeKickoffText,
  composeLiveSnapshotText,
  composeFullTimeText,
} from "./lib/match-live.mjs";

import { runVideoCoverage, VIDEO_MEMORY_DAYS } from "./lib/video-posts.mjs";
import { runOfficialLiveCoverage } from "./lib/official-live.mjs";
import { runGrowthCoverage, POLL_MEMORY_MS } from "./lib/growth.mjs";
import { runSponsoredAds, AD_MEMORY_MS } from "./lib/monetization.mjs";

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
export const DEFAULT_AUTO_NEWS_PER_RUN = 1; // خبر واحد في الجولة التلقائية مع الحفاظ على جدولة النشر المنتظمة
export const DEFAULT_MANUAL_NEWS_PER_RUN = 3; // حتى 3 أخبار جديدة عند تشغيل mode=news يدوياً ما لم يُحدد العدد
export const NEWS_POST_GAP_MS = 4000; // فاصل 4 ثوانٍ بين منشور وآخر داخل الدفعة الواحدة (أسرع وأبعد عن حدود تيليجرام)
export const EVERGREEN_COOLDOWN_DAYS = 21; // المقالات الدائمة تُعاد مشاركتها كل 21 يوماً فقط على الأكثر
export const RECENT_ARTICLE_WINDOW_MS = 40 * 60 * 60 * 1000; // المقالات الإخبارية ومواعيد المباريات تُشارك فقط خلال 40 ساعة من نشرها على الموقع

const LINEUP_MEMORY_MS = 4 * DAY_MS; // نحتفظ بذاكرة التشكيلات وأحداث المباريات 4 أيام (وتُنظَّف تلقائياً بعدها)
const MATCH_MEMORY_MS = 4 * DAY_MS;
const QUOTE_MEMORY_MS = 21 * DAY_MS;

/* ───────────── إدارة ملف الذاكرة (state) ───────────── */

export function defaultState() {
  return {
    version: 2,
    sentNews: {},
    failedBodyLinks: {},
    sentNewsTitles: [],
    lineups: {},
    matchEvents: {},
    quotes: {},
    articleSentAt: {},
    tipSentAt: {},
    sentVideos: {},
    officialLive: {},
    officialLiveChecks: {},
    growthPolls: {},
    growthWelcomeSentAt: 0,
    publishedAds: {},
    lastGoalVideoAt: 0,
    lastExclusiveVideoAt: 0,
    lastVideoKind: "",
    lastArticleCategory: "",
    lastRunAt: null,
  };
}

export function loadState(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return defaultState();
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!raw || typeof raw !== "object") return defaultState();
    return {
      version: 2,
      sentNews: raw.sentNews && typeof raw.sentNews === "object" ? raw.sentNews : {},
      failedBodyLinks: raw.failedBodyLinks && typeof raw.failedBodyLinks === "object" ? raw.failedBodyLinks : {},
      sentNewsTitles: Array.isArray(raw.sentNewsTitles) ? raw.sentNewsTitles.filter((x) => x && x.title) : [],
      lineups: raw.lineups && typeof raw.lineups === "object" ? raw.lineups : {},
      matchEvents: raw.matchEvents && typeof raw.matchEvents === "object" ? raw.matchEvents : {},
      quotes: raw.quotes && typeof raw.quotes === "object" ? raw.quotes : {},
      articleSentAt: raw.articleSentAt && typeof raw.articleSentAt === "object" ? raw.articleSentAt : {},
      tipSentAt: raw.tipSentAt && typeof raw.tipSentAt === "object" ? raw.tipSentAt : {},
      sentVideos: raw.sentVideos && typeof raw.sentVideos === "object" ? raw.sentVideos : {},
      officialLive: raw.officialLive && typeof raw.officialLive === "object" ? raw.officialLive : {},
      officialLiveChecks: raw.officialLiveChecks && typeof raw.officialLiveChecks === "object" ? raw.officialLiveChecks : {},
      growthPolls: raw.growthPolls && typeof raw.growthPolls === "object" ? raw.growthPolls : {},
      growthWelcomeSentAt: Number(raw.growthWelcomeSentAt || 0) || 0,
      publishedAds: raw.publishedAds && typeof raw.publishedAds === "object" ? raw.publishedAds : {},
      lastGoalVideoAt: Number(raw.lastGoalVideoAt || 0) || 0,
      lastExclusiveVideoAt: Number(raw.lastExclusiveVideoAt || 0) || 0,
      lastVideoKind: typeof raw.lastVideoKind === "string" ? raw.lastVideoKind : "",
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
  for (const [link, ts] of Object.entries(state.sentNews || {})) {
    if (!Number.isFinite(Number(ts)) || Number(ts) < cutoff) delete state.sentNews[link];
  }
  const failedCutoff = nowMs - NEWS_MAX_AGE_HOURS * 3600 * 1000;
  for (const [link, ts] of Object.entries(state.failedBodyLinks || {})) {
    if (!Number.isFinite(Number(ts)) || Number(ts) < failedCutoff) delete state.failedBodyLinks[link];
  }
  state.sentNewsTitles = (state.sentNewsTitles || [])
    .filter((e) => Number(e.ts) >= cutoff)
    .slice(-MAX_TITLES_MEMORY);

  for (const [id, val] of Object.entries(state.lineups || {})) {
    const ts = Number(val && typeof val === "object" ? (val.ts || val.updatedAt) : val);
    if (!Number.isFinite(ts) || ts < nowMs - LINEUP_MEMORY_MS) delete state.lineups[id];
  }
  for (const [id, entry] of Object.entries(state.matchEvents || {})) {
    const ts = entry && typeof entry === "object" ? Number(entry.ts || entry.updatedAt || 0) : Number(entry);
    if (!entry || !Number.isFinite(ts) || ts < nowMs - MATCH_MEMORY_MS) {
      delete state.matchEvents[id];
    }
  }
  for (const [k, ts] of Object.entries(state.quotes || {})) {
    if (!Number.isFinite(Number(ts)) || Number(ts) < nowMs - QUOTE_MEMORY_MS) delete state.quotes[k];
  }
  if (!state.sentVideos || typeof state.sentVideos !== "object") state.sentVideos = {};
  const videoCutoff = nowMs - VIDEO_MEMORY_DAYS * DAY_MS;
  for (const [k, ts] of Object.entries(state.sentVideos)) {
    if (!Number.isFinite(Number(ts)) || Number(ts) < videoCutoff) delete state.sentVideos[k];
  }
  // ذاكرة منشورات البث الرسمي تبقى 30 يوماً حتى لا يُعاد نشر البث نفسه، وفحوص المرشحين السلبية يوم واحد فقط
  if (state.officialLive && typeof state.officialLive === "object") {
    const olCutoff = nowMs - 30 * DAY_MS;
    for (const [k, ts] of Object.entries(state.officialLive)) {
      if (!Number.isFinite(Number(ts)) || Number(ts) < olCutoff) delete state.officialLive[k];
    }
  }
  if (state.officialLiveChecks && typeof state.officialLiveChecks === "object") {
    const ocCutoff = nowMs - DAY_MS;
    for (const [k, ts] of Object.entries(state.officialLiveChecks)) {
      if (!Number.isFinite(Number(ts)) || Number(ts) < ocCutoff) delete state.officialLiveChecks[k];
    }
  }
  // ذاكرة استطلاعات النمو تبقى 30 يوماً (لا نستطلع نفس المباراة مرتين)؛ ووقت الترحيب المثبّت دائم فلا يُحذف أبداً
  if (state.growthPolls && typeof state.growthPolls === "object") {
    const gpCutoff = nowMs - POLL_MEMORY_MS;
    for (const [k, ts] of Object.entries(state.growthPolls)) {
      if (!Number.isFinite(Number(ts)) || Number(ts) < gpCutoff) delete state.growthPolls[k];
    }
  }
  state.growthWelcomeSentAt = Number(state.growthWelcomeSentAt || 0) || 0;
  // ذاكرة الإعلانات الممولة المدفوعة تُحفظ سنة كاملة (لا يُنشر نفس الإعلان المعتمد مرتين أبداً)
  if (!state.publishedAds || typeof state.publishedAds !== "object") state.publishedAds = {};
  else {
    const adCutoff = nowMs - AD_MEMORY_MS;
    for (const [k, ts] of Object.entries(state.publishedAds)) {
      if (!Number.isFinite(Number(ts)) || Number(ts) < adCutoff) delete state.publishedAds[k];
    }
  }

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

/**
 * دمج حالتي ذاكرة (مثلاً: ذاكرة الجولة المستمرة + ذاكرة تشغيل يدوي أو فرع bot-state) دون فقدان أي خبر أو هدف أو تشكيلة سُجّلت.
 * القاعدة: اتحاد المفاتيح مع أحدث طابع زمني، ودمج مفاتيح الأحداث المرسلة داخل كل مباراة، والحفاظ على finalSent حتى لا تُعاد صافرة النهاية.
 */
export function mergeStates(a, b) {
  const norm = (raw) => {
    const base = defaultState();
    if (!raw || typeof raw !== "object") return base;
    return {
      ...base,
      sentNews: raw.sentNews && typeof raw.sentNews === "object" ? raw.sentNews : {},
      failedBodyLinks: raw.failedBodyLinks && typeof raw.failedBodyLinks === "object" ? raw.failedBodyLinks : {},
      sentNewsTitles: Array.isArray(raw.sentNewsTitles) ? raw.sentNewsTitles.filter((x) => x && x.title) : [],
      lineups: raw.lineups && typeof raw.lineups === "object" ? raw.lineups : {},
      matchEvents: raw.matchEvents && typeof raw.matchEvents === "object" ? raw.matchEvents : {},
      quotes: raw.quotes && typeof raw.quotes === "object" ? raw.quotes : {},
      articleSentAt: raw.articleSentAt && typeof raw.articleSentAt === "object" ? raw.articleSentAt : {},
      tipSentAt: raw.tipSentAt && typeof raw.tipSentAt === "object" ? raw.tipSentAt : {},
      sentVideos: raw.sentVideos && typeof raw.sentVideos === "object" ? raw.sentVideos : {},
      officialLive: raw.officialLive && typeof raw.officialLive === "object" ? raw.officialLive : {},
      officialLiveChecks: raw.officialLiveChecks && typeof raw.officialLiveChecks === "object" ? raw.officialLiveChecks : {},
      growthPolls: raw.growthPolls && typeof raw.growthPolls === "object" ? raw.growthPolls : {},
      growthWelcomeSentAt: Number(raw.growthWelcomeSentAt || 0) || 0,
      publishedAds: raw.publishedAds && typeof raw.publishedAds === "object" ? raw.publishedAds : {},
      lastGoalVideoAt: Number(raw.lastGoalVideoAt || 0) || 0,
      lastExclusiveVideoAt: Number(raw.lastExclusiveVideoAt || 0) || 0,
      lastVideoKind: typeof raw.lastVideoKind === "string" ? raw.lastVideoKind : "",
      lastArticleCategory: typeof raw.lastArticleCategory === "string" ? raw.lastArticleCategory : "",
      lastRunAt: raw.lastRunAt || null,
    };
  };
  const sa = norm(a);
  const sb = norm(b);
  const out = defaultState();

  const mergeTsMap = (m1, m2) => {
    const res = {};
    for (const src of [m1, m2]) {
      for (const [k, v] of Object.entries(src || {})) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) res[k] = Math.max(Number(res[k] || 0), n);
      }
    }
    return res;
  };

  out.sentNews = mergeTsMap(sa.sentNews, sb.sentNews);
  out.failedBodyLinks = mergeTsMap(sa.failedBodyLinks, sb.failedBodyLinks);
  out.lineups = mergeTsMap(sa.lineups, sb.lineups);
  out.quotes = mergeTsMap(sa.quotes, sb.quotes);
  out.articleSentAt = mergeTsMap(sa.articleSentAt, sb.articleSentAt);
  out.tipSentAt = mergeTsMap(sa.tipSentAt, sb.tipSentAt);
  out.sentVideos = mergeTsMap(sa.sentVideos, sb.sentVideos);
  out.officialLive = mergeTsMap(sa.officialLive, sb.officialLive);
  out.officialLiveChecks = mergeTsMap(sa.officialLiveChecks, sb.officialLiveChecks);
  out.growthPolls = mergeTsMap(sa.growthPolls, sb.growthPolls);
  out.growthWelcomeSentAt = Math.max(Number(sa.growthWelcomeSentAt || 0), Number(sb.growthWelcomeSentAt || 0));
  out.publishedAds = mergeTsMap(sa.publishedAds, sb.publishedAds);
  out.lastGoalVideoAt = Math.max(Number(sa.lastGoalVideoAt || 0), Number(sb.lastGoalVideoAt || 0));
  out.lastExclusiveVideoAt = Math.max(Number(sa.lastExclusiveVideoAt || 0), Number(sb.lastExclusiveVideoAt || 0));

  const titlesMap = new Map();
  for (const e of [...sa.sentNewsTitles, ...sb.sentNewsTitles]) {
    const t = String(e.title || "").trim();
    const ts = Number(e.ts || 0);
    if (!t || !Number.isFinite(ts)) continue;
    const prev = titlesMap.get(t);
    if (!prev || ts >= prev.ts) titlesMap.set(t, { title: e.title, ts });
  }
  out.sentNewsTitles = [...titlesMap.values()].sort((x, y) => x.ts - y.ts);

  out.matchEvents = {};
  const matchIds = new Set([...Object.keys(sa.matchEvents), ...Object.keys(sb.matchEvents)]);
  for (const id of matchIds) {
    const ea = sa.matchEvents[id] && typeof sa.matchEvents[id] === "object" ? sa.matchEvents[id] : {};
    const eb = sb.matchEvents[id] && typeof sb.matchEvents[id] === "object" ? sb.matchEvents[id] : {};
    out.matchEvents[id] = {
      ...ea,
      ...eb,
      ts: Math.max(Number(ea.ts || 0), Number(eb.ts || 0)),
      kickoffSent: Math.max(Number(ea.kickoffSent || 0), Number(eb.kickoffSent || 0)),
      finalSent: Math.max(Number(ea.finalSent || 0), Number(eb.finalSent || 0)),
      sent: mergeTsMap(ea.sent, eb.sent),
    };
  }

  const ta = Date.parse(sa.lastRunAt || "") || 0;
  const tb = Date.parse(sb.lastRunAt || "") || 0;
  out.lastRunAt = tb >= ta ? (sb.lastRunAt || sa.lastRunAt) : sa.lastRunAt;
  out.lastArticleCategory =
    tb >= ta
      ? sb.lastArticleCategory || sa.lastArticleCategory
      : sa.lastArticleCategory || sb.lastArticleCategory;
  out.lastVideoKind =
    tb >= ta
      ? sb.lastVideoKind || sa.lastVideoKind
      : sa.lastVideoKind || sb.lastVideoKind;
  return out;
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
const EXPLICIT_NON_FOOTBALL_TITLE_RE = /الفورمولا|سباق السيارات|التنس|مضرب|كرة اليد|كرة السلة|الملاكمة|كرة الطائرة|السباحة|وزير الاتصال|وزارة الاتصال|الصحافة البيئية/;
const DEATH_MEMORIAL_TITLE_RE = /وفاة|وفاه|تعزية|تعزّي|تعزي\s+(?:في|ل)|أداء واجب العزاء/;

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
    // عناوين الفيديو (مثل «فيديو: ...») لا تُنشر كنص — نتخطاها تماماً
    if (/^\s*فيديو\s*[:：|–-]/.test(String(item.title || ""))) continue;

    const ageMs = nowMs - item.timestamp;
    // أخبار طازجة فقط (آخر 12 ساعة) ولا تواريخ مستقبلية مشوشة (مسموح تفاوت ساعات قليل لفرق التوقيت)
    if (ageMs > NEWS_MAX_AGE_HOURS * 60 * 60 * 1000 || ageMs < -3 * 60 * 60 * 1000) continue;

    if (state.sentNews[item.canonicalLink] || state.sentNews[item.link]) continue;
    if (state.failedBodyLinks && state.failedBodyLinks[item.canonicalLink]) continue;

    if (GENERAL_SOURCE_DOMAINS_RE.test(`${item.feedUrl || ""} ${item.link || ""}`)) {
      if (!HARD_FOOTBALL_RE.test(String(item.title || "").replace(/بوسليماني/g, " "))) continue; // الصحف العامة لا يُقبل منها إلا عنوان فيه دليل كروي صريح (وليس «بوسليماني» لبوسليماني وزير الاتصال!)
    }
    if (DEATH_MEMORIAL_TITLE_RE.test(String(item.title || ""))) continue; // لا أخبار وفيات أو تعازٍ أبداً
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

/**
 * جلب المتن الكامل للأخبار المرشحة ونشره داخل رسائل القناة مباشرة (بلا روابط مصادر خارجية ولا كلمة «تفاصيل» المؤدية لمواقع).
 */
async function runFullBodyNews(ctx) {
  const { state, nowMs, chatId, dryRun, persist } = ctx;
  const rawItems = ctx.rssItems ?? (await fetchAllRssItems());
  const maxCount = Math.max(1, Math.min(15, Number(ctx.maxNews) || DEFAULT_MANUAL_NEWS_PER_RUN));
  const gapMs = dryRun ? 0 : (ctx.newsGapMs ?? NEWS_POST_GAP_MS);
  const failedLinks = new Set();
  const failedDetails = [];
  const batchLinks = new Set();
  const batchTitles = [];
  const published = [];
  const quotePool = ctx.quotePool || [];
  ctx.quotePool = quotePool;

  // هل نجلب صفحات HTML للمتن؟
  // - في التشغيل الحقيقي (من الجدولة أو يدوي عبر CLI بلا تمرير rssItems): نعم دائماً!
  // - عند استدعاء الدالة برمجياً بتمرير rssItems فقط: لا نتصل بالشبكة إلا إذا مُرّر fetchBodies=true أو fixturePages أو وُجد bodyParagraphs داخل العنصر.
  const fetchBodies =
    ctx.fetchBodies !== undefined
      ? ctx.fetchBodies
      : Boolean(ctx.fixturePages) || !ctx.rssItemsProvided;

  const triedLinks = new Set();
  const maxAttemptsTotal = Math.min(45, Math.max(20, maxCount * 8));

  while (published.length < maxCount && triedLinks.size < maxAttemptsTotal) {
    const candidates = getEligibleNews(rawItems, state, nowMs).filter(
      (c) =>
        !triedLinks.has(c.canonicalLink) &&
        !failedLinks.has(c.canonicalLink) &&
        !batchLinks.has(c.canonicalLink) &&
        !batchTitles.some((t) => newsStoriesOverlap(t, c.title))
    );
    if (candidates.length === 0) break;

    const slice = candidates.slice(0, Math.min(5, Math.max(1, maxCount - published.length + 3)));
    // نبضة جزائرية متوازنة: فرصة واحدة مضمونة لأهم خبر جزائري طازج (الرابطة/أنديتنا أو المنتخب) في الدفعة الواحدة
    // عند توفره دون المساس بسقف maxCount الإجمالي ودون تغيير قالب الخبر ولا ترتيب getEligibleNews.
    if (
      ctx.boostAlgeria !== false &&
      maxCount >= 2 &&
      !published.some((p) => p.bucket === "algeria-league" || p.bucket === "algeria-stars")
    ) {
      const localPick = candidates.find((c) => c.bucket === "algeria-league" || c.bucket === "algeria-stars");
      if (localPick) {
        slice.splice(0, slice.length, localPick, ...slice.filter((c) => c.canonicalLink !== localPick.canonicalLink));
      }
    }
    for (const c of slice) triedLinks.add(c.canonicalLink);

    // جلب متون الدفعة بالتوازي لسرعة التنفيذ
    const bodies = await Promise.all(
      slice.map(async (cand) => {
        if (Array.isArray(cand.bodyParagraphs) && cand.bodyParagraphs.length) {
          const paras = cand.bodyParagraphs.map((p) => String(p || "").trim()).filter(Boolean);
          return { ok: isSufficientBody(paras) || paras.length >= 2, status: 200, paragraphs: paras, imageUrl: cand.imageUrl || "" };
        }
        if (!fetchBodies) {
          // وضع الاختبارات التي تمرر rssItems فقط بلا متون ولا fixturePages: تستخدم الملخص داخل القناة بلا أي رابط.
          return { ok: true, status: 200, paragraphs: [], imageUrl: "", fromSummaryOnly: true };
        }
        try {
          return await fetchArticleBody(cand, { fixturePages: ctx.fixturePages, timeoutMs: ctx.bodyTimeoutMs || 14000 });
        } catch {
          return { ok: false, status: 0, paragraphs: [] };
        }
      })
    );

    for (let idx = 0; idx < slice.length; idx++) {
      if (published.length >= maxCount) break;
      const cand = slice[idx];
      const b = bodies[idx];

      if (Array.isArray(b?.paragraphs) && b.paragraphs.length) {
        for (const st of extractStatementsFromParagraphs(b.paragraphs, cand)) {
          if (!quotePool.some((q) => q.quoteKey === st.quoteKey) && !state.quotes[st.quoteKey]) {
            quotePool.push(st);
          }
        }
      }

      if (!b.ok) {
        // تعذّر جلب المتن (مثل حظر صفحة فرانس24 403): لا نختلق متناً ولا نرسل رابطاً لمصدر خارجي، وننتقل للخبر التالي المتاح!
        // نتذكر الرابط فقط للعناوين المحظورة 403/404 لمدة نافذة الأخبار حتى لا نضيع وقت الجولة بتكرار فشلها كل 10 دقائق.
        if (!dryRun && (b.status === 403 || b.status === 404 || b.status === 401)) {
          state.failedBodyLinks[cand.canonicalLink] = nowMs;
          persist();
        }
        continue;
      }

      if (batchTitles.some((t) => newsStoriesOverlap(t, cand.title))) continue;

      const chosenForPost = {
        ...cand,
        bodyParagraphs: b.paragraphs && b.paragraphs.length ? b.paragraphs : undefined,
        imageUrl:
          cand.imageUrl && !/logo|sna_logo/i.test(cand.imageUrl)
            ? cand.imageUrl
            : b.imageUrl || cand.imageUrl || "",
      };
      // لو كنا في وضع fallback بدون fetchBodies نمرر summary ليستعمله composeNewsPost
      if (!chosenForPost.bodyParagraphs && b.fromSummaryOnly) {
        chosenForPost.bodyParagraphs = [cand.summary || cand.title];
      }

      if (published.length > 0 && gapMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, gapMs));
      }

      const post = composeNewsPost(chosenForPost);
      console.log(
        `المرشح للنشر (${published.length + 1}/${maxCount} — أولوية ${chosenForPost.priority} — ${chosenForPost.bucket} — عدد فقرات المتن: ${(chosenForPost.bodyParagraphs || []).length}): ${chosenForPost.title}`
      );
      const res = await publishPost(post, { chatId, dryRun });
      if (!res.ok) {
        failedLinks.add(chosenForPost.canonicalLink);
        failedDetails.push(`${chosenForPost.title.slice(0, 45)}: ${res.description || "سبب غير معروف"}`);
        console.error(`تعذّر إرسال خبر «${chosenForPost.title}»: ${res.description}`);
        if (/chat not found|bot is not a member|Forbidden|bot was blocked|401|Unauthorized/i.test(res.description || "")) {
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
          ? `معاينة (لم يُرسل فعلياً): ${chosenForPost.title}`
          : `تم نشر الخبر كاملاً داخل القناة (${res.method} #${res.messageId || ""}، رسائل: ${res.messagesSent || 1}): ${chosenForPost.title}`
      );
      batchLinks.add(chosenForPost.canonicalLink);
      batchTitles.push(chosenForPost.title);
      published.push({
        type: "news",
        title: chosenForPost.title,
        bucket: chosenForPost.bucket,
        link: chosenForPost.link,
        messageId: res.messageId || null,
        method: res.method,
        previewText: post.text,
        imageUrl: post.imageUrl || "",
        bodyParagraphCount: (chosenForPost.bodyParagraphs || []).length,
      });

      if (!dryRun) {
        state.sentNews[chosenForPost.canonicalLink] = nowMs;
        state.sentNewsTitles.push({ title: chosenForPost.title, ts: nowMs });
        state.lastRunAt = new Date(nowMs).toISOString();
        persist();
      }
    }
  }

  if (published.length === 0) {
    // إن فشلت بعض مرشحات الصفحات (متن غير كافٍ أو حظر 403) لكن لدينا بقية أخبار يمكن الاعتماد فيها على مقاطعها:
    // لا نرجع فشلاً مخيفاً للمهمة، بل نعتبر الجولة بلا أخبار مكتملة المتن فقط إن لم يكن الخطأ من تيليجرام نفسه.
    return {
      ok: true,
      type: "none",
      feedStats: Array.isArray(rawItems.feedStats) ? rawItems.feedStats : [],
      items: [],
      count: 0,
      notes: failedDetails.length ? failedDetails.slice(0, 3) : undefined,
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

/**
 * تغطية التشكيلات الرسمية قبل المباريات والأهداف والبطاقات وحالات التسلل وVAR خلال المباريات الجارية (ESPN الرسمي).
 */
export async function runMatchCoverage(ctx) {
  const { state, nowMs, chatId, dryRun, persist } = ctx;
  const out = { ok: true, count: 0, items: [], lineupsCount: 0, liveCount: 0, finalCount: 0 };

  let allMatches = [];
  try {
    allMatches = await fetchScoreboardsForNow(nowMs, {
      espnFixtures: ctx.espnFixtures,
      fetchEspnJson: ctx.fetchEspnJson,
      leagues: ctx.matchLeagues,
    });
  } catch (err) {
    console.log(`تنبيه: تعذّر جلب جدول المباريات الحية (${err.message}) — نكمل نشر الأخبار بلا توقف.`);
    return out;
  }
  if (!allMatches.length) return out;

  const syncScoresFromSummary = (m, summary) => {
    const comps = summary?.header?.competitions?.[0]?.competitors;
    if (!Array.isArray(comps)) return;
    for (const c of comps) {
      const val = c?.score !== undefined && c.score !== null && c.score !== "" ? Number(c.score) : NaN;
      if (!Number.isFinite(val)) continue;
      const tid = String(c.team?.id || "");
      if (c.homeAway === "home" || (tid && (tid === String(m.home.id) || tid === String(m.home.altId || "")))) m.home.score = val;
      if (c.homeAway === "away" || (tid && (tid === String(m.away.id) || tid === String(m.away.altId || "")))) m.away.score = val;
    }
  };

  const inList = allMatches.filter((m) => m.state === "in");
  const postRecent = allMatches.filter(
    (m) =>
      m.state === "post" &&
      !(state.matchEvents[m.id] && state.matchEvents[m.id].finalSent) &&
      Number.isFinite(m.kickoffMs) &&
      nowMs - m.kickoffMs >= 95 * 60 * 1000 &&
      nowMs - m.kickoffMs <= 4.5 * 60 * 60 * 1000 &&
      (!state.matchEvents[m.id] || !state.matchEvents[m.id].finalSent)
  );
  const trackedPost = allMatches.filter(
    (m) =>
      m.state === "post" &&
      state.matchEvents[m.id] &&
      !state.matchEvents[m.id].finalSent &&
      nowMs - Number(state.matchEvents[m.id].ts || 0) < 36 * 3600 * 1000
  );
  // نافذة بحث واسعة (150 دقيقة قبل الانطلاق) لكي لا نفوّت التشكيلة حين تُنشر رسمياً (~ساعة قبل البداية)،
  // والشرط الحاسم في التنفيذ هو state === "pre" + 11 أساسياً لكل فريق (فلا تنشر أبداً قبل يوم كامل!).
  const preSoon = allMatches
    .filter(
      (m) =>
        m.state === "pre" &&
        !state.lineups[m.id] &&
        Number.isFinite(m.kickoffMs) &&
        m.kickoffMs - nowMs <= 150 * 60 * 1000 &&
        m.kickoffMs - nowMs >= -20 * 60 * 1000
    )
    .sort((a, b) => a.kickoffMs - b.kickoffMs)
    .slice(0, 40);

  const allIds = new Map();
  for (const m of [...inList, ...trackedPost, ...postRecent, ...preSoon]) {
    if (!allIds.has(m.id)) allIds.set(m.id, m);
  }

  let summaries = new Map();
  try {
    summaries = await fetchMatchSummaries([...allIds.values()], {
      espnFixtures: ctx.espnFixtures,
      fetchEspnJson: ctx.fetchEspnJson,
    });
  } catch (err) {
    console.log(`تنبيه: تعذّر جلب تفاصيل المباريات (${err.message}).`);
  }

  let botBlocked = false;
  const publishPlainText = async (text) => {
    if (botBlocked) return { ok: false, description: "blocked-earlier" };
    const cleanPost = {
      text: String(text || ""),
      caption: String(text || ""),
      imageUrl: "",
      extraTexts: [],
      disablePreview: true,
    };
    const res = await publishPost(cleanPost, { chatId, dryRun });
    if (!res.ok && /chat not found|bot is not a member|Forbidden|bot was blocked|401|Unauthorized/i.test(res.description || "")) {
      botBlocked = true;
      out.blockedReason = res.description;
      out.ok = true;
    }
    return res;
  };

  const saveMatchEntry = (id, entry) => {
    entry.ts = nowMs;
    if (!dryRun) {
      state.matchEvents[id] = entry;
      state.lastRunAt = new Date(nowMs).toISOString();
      persist();
    }
  };

  // 1) التشكيلات الأساسية الرسمية قبل الانطلاق فقط (state === "pre" و 11+11 أساسي لكل فريق)
  for (const m of preSoon) {
    if (botBlocked) break;
    const summary = summaries.get(String(m.id));
    if (!summary) continue;
    const headerState = summary?.header?.competitions?.[0]?.status?.type?.state;
    if (headerState && headerState !== "pre") continue;

    const hl = extractLineupForSide(summary, m, "home");
    const al = extractLineupForSide(summary, m, "away");
    if (hl.startersCount < 11 || al.startersCount < 11) continue;

    const text = composeLineupText(m, hl, al);
    const res = await publishPlainText(text);
    if (!res.ok) continue;

    if (!dryRun) {
      state.lineups[String(m.id)] = nowMs;
      state.lastRunAt = new Date(nowMs).toISOString();
      persist();
    }
    out.lineupsCount++;
    out.items.push({
      type: "lineup",
      title: `تشكيلة ${m.home.ar} × ${m.away.ar}`,
      previewText: text,
      messageId: res.messageId || null,
    });
  }

  // 2) المباريات الجارية (state === "in"): الأهداف والمسجلون والدقائق والأهداف العكسية والطرد والأهداف الملغية فورية،
  //    والبطاقات الصفراء وحالات التسلل مجمّعة في رسالة «مستجدات المباراة» واحدة للمباراة في الجولة.
  for (const m of inList) {
    if (botBlocked) break;
    const summary = summaries.get(String(m.id));
    if (!summary) continue;
    const sState = summary?.header?.competitions?.[0]?.status?.type?.state || m.state;
    if (sState !== "in") continue;
    syncScoresFromSummary(m, summary);

    const allKe = parseKeyEvents(summary, m);
    const allCm = parseCommentaryEvents(summary, m);
    const instantAll = [
      ...allKe.filter((e) => e.kind === "goal" || e.kind === "ownGoal" || e.kind === "red"),
      ...allCm.filter((e) => e.kind === "varNoGoal"),
    ].sort((a, b) => a.sortSec - b.sortSec);
    const digestAll = [
      ...allKe.filter((e) => e.kind === "yellow"),
      ...allCm.filter((e) => e.kind === "offside"),
    ].sort((a, b) => a.sortSec - b.sortSec);

    // نستخدم نسخة عمل محلية حتى في dryRun لا تُمرّر إلى state (state يظل نظيفاً بالكامل في dryRun)
    const existing = state.matchEvents[m.id];
    let entry = existing
      ? { ...existing, sent: { ...(existing.sent || {}) } }
      : { ts: nowMs, kickoffSent: 0, finalSent: 0, sent: {} };

    if (!existing) {
      const elapsedMs = nowMs - Number(m.kickoffMs || nowMs);
      if (Number.isFinite(elapsedMs) && elapsedMs > 15 * 60 * 1000) {
        const snapText = composeLiveSnapshotText(m, summary);
        const res = await publishPlainText(snapText);
        if (res.ok) {
          if (!dryRun) {
            for (const e of [...allKe, ...allCm]) {
              entry.sent[e.key] = nowMs;
              for (const ak of e.alsoKeys || []) entry.sent[ak] = nowMs;
            }
            entry.kickoffSent = nowMs;
          }
          saveMatchEntry(m.id, entry);
          out.liveCount++;
          out.items.push({
            type: "live",
            title: `تغطية مباشرة: ${m.home.ar} × ${m.away.ar}`,
            previewText: snapText,
            messageId: res.messageId || null,
          });
        }
        continue;
      }
    }

    if (!entry.kickoffSent) {
      const kText = composeKickoffText(m);
      const r = await publishPlainText(kText);
      if (r.ok) {
        entry.kickoffSent = nowMs;
        out.liveCount++;
        out.items.push({
          type: "live",
          title: `انطلاق: ${m.home.ar} × ${m.away.ar}`,
          previewText: kText,
          messageId: r.messageId || null,
        });
        saveMatchEntry(m.id, entry);
      }
    }

    const isUnsent = (e) => !entry.sent[e.key] && !(e.alsoKeys || []).some((k) => entry.sent[k]);
    const newInstant = instantAll.filter(isUnsent).slice(0, 10);
    for (const ev of newInstant) {
      const r = await publishPlainText(ev.text);
      if (r.ok) {
        entry.sent[ev.key] = nowMs;
        for (const ak of ev.alsoKeys || []) entry.sent[ak] = nowMs;
        out.liveCount++;
        const plainTitle = ev.text.split("\n")[0].replace(/^[^\s]+\s/, "").trim();
        out.items.push({
          type: "live",
          title: `${plainTitle} — ${m.home.ar} × ${m.away.ar}`,
          previewText: ev.text,
          messageId: r.messageId || null,
        });
        saveMatchEntry(m.id, entry);
      }
    }

    const newDigest = digestAll.filter(isUnsent);
    if (newDigest.length) {
      const yLines = newDigest.filter((e) => e.kind === "yellow").map((e) => e.line);
      const oLines = newDigest.filter((e) => e.kind === "offside").map((e) => e.line);
      const dText = composeMatchDigestText(m, yLines, oLines);
      const r = await publishPlainText(dText);
      if (r.ok) {
        for (const e of newDigest) entry.sent[e.key] = nowMs;
        out.liveCount++;
        out.items.push({
          type: "live",
          title: `مستجدات: ${m.home.ar} × ${m.away.ar}`,
          previewText: dText,
          messageId: r.messageId || null,
        });
        saveMatchEntry(m.id, entry);
      }
    }

    if (!dryRun) saveMatchEntry(m.id, entry);
  }

  // 3) صافرة النهاية مرة واحدة مع النتيجة النهائية والمسجّلين (للمباريات التي تابعناها أو انتهت للتو).
  const postCandidates = allMatches.filter((m) => {
    if (botBlocked) return false;
    if (m.state !== "post") {
      const summary = summaries.get(String(m.id));
      const sState = summary?.header?.competitions?.[0]?.status?.type?.state;
      if (sState !== "post" || !state.matchEvents[m.id]) return false;
    }
    const tracked = Boolean(state.matchEvents[m.id] && !state.matchEvents[m.id].finalSent);
    const recentUntracked =
      !state.matchEvents[m.id] &&
      Number.isFinite(m.kickoffMs) &&
      nowMs - m.kickoffMs >= 95 * 60 * 1000 &&
      nowMs - m.kickoffMs <= 4.5 * 60 * 60 * 1000;
    return tracked || recentUntracked;
  });
  for (const m of postCandidates) {
    if (botBlocked) break;
    const summary = summaries.get(String(m.id));
    if (summary) syncScoresFromSummary(m, summary);
    const text = composeFullTimeText(m, summary || {});
    const r = await publishPlainText(text);
    if (r.ok) {
      const prev = state.matchEvents[m.id] || { sent: {}, kickoffSent: 1 };
      if (!dryRun) {
        state.matchEvents[m.id] = { ...prev, finalSent: nowMs, ts: nowMs };
        state.lastRunAt = new Date(nowMs).toISOString();
        persist();
      }
      out.finalCount++;
      out.liveCount++;
      out.items.push({
        type: "live",
        title: `نهاية المباراة: ${m.home.ar} × ${m.away.ar}`,
        previewText: text,
        messageId: r.messageId || null,
      });
    }
  }

  out.count = out.items.length;
  out.matches = allMatches;
  out.summaries = summaries;
  return out;
}

async function attemptType(type, ctx) {
  const { state, nowMs, siteUrl, chatId, dryRun, persist } = ctx;

  if (type === "news") {
    return runFullBodyNews(ctx);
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
  const maxNewsRaw = Number(
    options.maxNews ?? (mode === "auto" ? DEFAULT_AUTO_NEWS_PER_RUN : DEFAULT_MANUAL_NEWS_PER_RUN)
  );
  const requestedMaxNews = Number.isFinite(maxNewsRaw) ? Math.max(1, Math.min(15, maxNewsRaw)) : DEFAULT_MANUAL_NEWS_PER_RUN;
  // في auto نمنع الرسائل المتتالية دون إبطاء الجدولة: خبر واحد لكل جولة، حتى لو مرّر المشغّل --max-news=4.
  const maxNews = mode === "auto" && !forceSlug ? 1 : requestedMaxNews;

  const isManualOnly = Boolean(forceSlug) || mode === "tip" || mode === "article" || mode === "ad";
  const isNewsFlow = !isManualOnly && (mode === "auto" || mode === "news" || mode === "matches" || mode === "live");

  // متى تعمل تغطية التشكيلات والمباريات الحية؟
  // - في التشغيل الحقيقي من GitHub Actions أو CLI: تعمل دائماً في الوضع التلقائي (auto والجدولة وnews).
  // - في الاختبارات البرمجية: تعمل إن مُرّر espnFixtures أو fetchEspnJson أو enableMatches === true (وتُعطّل في اختبارات الأخبار الصرفة التي تمرر rssItems فقط).
  const matchesEnabled =
    !isManualOnly &&
    options.skipMatchCoverage !== true &&
    (options.enableMatches === true ||
      Boolean(options.espnFixtures) ||
      typeof options.fetchEspnJson === "function" ||
      (!Array.isArray(options.rssItems) && (mode === "auto" || mode === "news")));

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
    fetchBodies: options.fetchBodies,
    fixturePages: options.fixturePages,
    bodyTimeoutMs: options.bodyTimeoutMs,
    espnFixtures: options.espnFixtures,
    fetchEspnJson: options.fetchEspnJson,
    matchLeagues: options.matchLeagues,
    videoOptions: options.videoOptions,
    rssItemsProvided: Array.isArray(options.rssItems),
    quotePool: [],
    tips: options.tips ?? loadTips(),
    articles: options.articles ?? loadSiteArticles(),
    rssItems: options.rssItems ?? null,
    boostAlgeria: options.boostAlgeria,
  };

  const matchResult = matchesEnabled
    ? await runMatchCoverage(ctx)
    : { ok: true, count: 0, items: [], lineupsCount: 0, liveCount: 0, finalCount: 0 };

  // إن كان الوضع خاصاً بالمباريات وحدها (غير متاح حالياً كخيار أساسي لكن يدعم برمجياً) أو إزالة البوت من القناة — نتوقف عن إزعاج القناة بمحاولات أخرى
  if (matchResult.blockedReason) {
    return {
      ok: true,
      type: matchResult.items.length ? "live" : "none",
      blockedReason: matchResult.blockedReason,
      count: matchResult.items.length,
      newsCount: 0,
      videosCount: 0,
      goalVideosCount: 0,
      exclusiveVideosCount: 0,
      lineupsCount: matchResult.lineupsCount || 0,
      liveCount: matchResult.liveCount || 0,
      statementsCount: 0,
      items: matchResult.items,
      newsItems: [],
      feedStats: [],
    };
  }

  if (!isNewsFlow) {
    if (mode === "ad") {
      // تشغيل يدوي صريح لنشر إعلان مدفوع معتمد (أو معاينته مع --dry-run) — مستقل تماماً عن منشورات الأخبار وعدادها.
      const adRes = await runSponsoredAds(
        { state, nowMs, chatId, dryRun, persist },
        {
          manual: true,
          adId: options.adId || "",
          ads: options.ads,
          adsFile: options.adsFile,
          apiFn: options.adApiFn,
        }
      );
      const first = adRes.items[0];
      return {
        ok: adRes.ok !== false,
        error: adRes.ok === false && adRes.notes?.length ? adRes.notes.join(" | ") : undefined,
        type: adRes.count ? "ad" : "none",
        count: adRes.count || 0,
        newsCount: 0,
        sponsoredAdCount: adRes.count || 0,
        notes: adRes.notes || [],
        title: first?.title || "",
        previewText: first?.previewText || "",
        items: adRes.items || [],
        newsItems: [],
      };
    }
    const res = await attemptType(forceSlug ? "article" : mode, ctx);
    return res || { ok: true, type: "none" };
  }

  // فيديوهات الأهداف بعد تسجيلها والفيديوهات الكروية الحصرية المتنوعة (MP4 أصلي داخل القناة بمشغّل تيليجرام).
  // تعمل تلقائياً في الجولات الحية (مثل تغطية المباريات)، وفي الاختبارات تعمل فقط عند تمرير enableVideos أو videoOptions أو تغيّب rssItems كمصفوفة.
  const videosEnabled =
    options.skipVideos !== true &&
    (options.enableVideos === true ||
      Boolean(options.videoOptions) ||
      (!Array.isArray(options.rssItems) && (mode === "auto" || mode === "news")));

  // خدمة «البث المباشر الرسمي والمجاني»: تفحص قنوات يوتيوب الرسمية (EPTV بقنواتها، CAF TV، FIFA) وتنشر رابط البث الحي الحقيقي فقط.
  // رسالة مستقلة صادقة بلا معاينة (disablePreview = true) ولا تُغيّر قالب الأخبار ولا قيود منشورات الأخبار.
  // في اختبارات الأخبار التي تمرّر rssItems كمصفوفة لا تعمل (فلا تُجري أي اتصال شبكي غير مقصود) إلا إذا فُعّلت صراحة أو مُرّر fetch لها.
  const officialLiveEnabled =
    options.skipOfficialLive !== true &&
    !isManualOnly &&
    (options.enableOfficialLive === true ||
      (!Array.isArray(options.rssItems) && (mode === "auto" || mode === "news")));

  let officialLiveResult = { ok: true, items: [], count: 0 };
  if (officialLiveEnabled) {
    try {
      officialLiveResult = await runOfficialLiveCoverage(
        { state, nowMs, chatId, dryRun, persist },
        {
          fetchImpl: options.officialLiveFetch,
          publishFn: options.officialLivePublishFn,
          sources: options.officialLiveSources,
          maxPostsPerRun: options.officialLiveMaxPostsPerRun,
        }
      );
    } catch (err) {
      console.log(`تنبيه خدمة البث المباشر الرسمي (لا يوقف نشر الأخبار): ${String(err?.message || err).slice(0, 120)}`);
      officialLiveResult = { ok: true, items: [], count: 0 };
    }
  }

  // حزمة نمو القناة العضوي: رسالة ترحيبية مثبتة بزر مشاركة (مرة واحدة فقط) + استطلاعات توقعات للقمم الجزائرية والكبرى (فاصل 20 ساعة).
  // تُرسل بقوالب مستقلة ولا تغيّر قالب الأخبار ولا تدخل في newsCount. تعمل تلقائياً في الجولات الحية auto/news بلا تعديل workflows.
  const growthEnabled =
    options.skipGrowth !== true &&
    !isManualOnly &&
    (options.enableGrowth === true ||
      (!Array.isArray(options.rssItems) && (mode === "auto" || mode === "news")));

  let growthResult = { ok: true, items: [], count: 0, welcomeCount: 0, pollCount: 0 };
  if (growthEnabled) {
    try {
      const go = options.growthOptions && typeof options.growthOptions === "object" ? options.growthOptions : {};
      growthResult = await runGrowthCoverage(
        { state, nowMs, chatId, dryRun, persist },
        {
          ...go,
          espnFixtures: go.espnFixtures !== undefined ? go.espnFixtures : options.espnFixtures,
          fetchEspnJson: go.fetchEspnJson !== undefined ? go.fetchEspnJson : options.fetchEspnJson,
          pollLeagues: go.pollLeagues !== undefined ? go.pollLeagues : options.pollLeagues,
        }
      );
    } catch (err) {
      console.log(`تنبيه خدمة نمو القناة (لا يوقف نشر الأخبار): ${String(err?.message || err).slice(0, 120)}`);
      growthResult = { ok: true, items: [], count: 0, welcomeCount: 0, pollCount: 0 };
    }
  }

  // الإعلانات والرعايات المدفوعة المتفق عليها فقط (content/channel-ads.json): منشور مستقل موسوم «إعلان ممول»، بلا إعلانات مراهنات أو قرصنة.
  // تُنشر فقط إعلانات approved:true في يوم publishAt نفسه وبين 09:00 و23:00 بتوقيت الجزائر (بحد أقصى إعلان ممول واحد في اليوم وبفاصل 10 ساعات)، برسائل مستقلة تمسّ قالب الأخبار صفراً.
  const adsEnabled =
    options.skipAds !== true &&
    !isManualOnly &&
    (options.enableAds === true ||
      (!Array.isArray(options.rssItems) && (mode === "auto" || mode === "news")));

  let adResult = { ok: true, items: [], count: 0, notes: [] };
  if (adsEnabled) {
    try {
      const ao = options.adOptions && typeof options.adOptions === "object" ? options.adOptions : {};
      adResult = await runSponsoredAds(
        { state, nowMs, chatId, dryRun, persist },
        {
          ...ao,
          ads: options.ads !== undefined ? options.ads : ao.ads,
          adsFile: options.adsFile !== undefined ? options.adsFile : ao.adsFile,
          apiFn: options.adApiFn || ao.apiFn,
        }
      );
    } catch (err) {
      console.log(`تنبيه خدمة الإعلانات الممولة (لا يوقف نشر الأخبار إطلاقاً): ${String(err?.message || err).slice(0, 120)}`);
      adResult = { ok: true, items: [], count: 0, notes: [] };
    }
  }

  let videoResult = { ok: true, items: [], count: 0, goalVideosCount: 0, exclusiveVideosCount: 0 };
  if (videosEnabled) {
    try {
      videoResult = await runVideoCoverage({
        ...ctx,
        availableMatches: matchResult.matches || [],
        availableSummaries: matchResult.summaries || new Map(),
      });
    } catch (err) {
      console.log(`تنبيه فيديوهات القناة (لا يوقف نشر الأخبار): ${String(err?.message || err).slice(0, 120)}`);
    }
  }

  if (!ctx.rssItems) {
    ctx.rssItems = await fetchAllRssItems();
  }

  const newsRes = await runFullBodyNews(ctx);
  const combinedItems = [...(growthResult.items || []), ...(officialLiveResult.items || []), ...(matchResult.items || []), ...(videoResult.items || []), ...(newsRes.items || []), ...(adResult.items || [])];

  // تصريحات اللاعبين والمدربين الحقيقية من المتون المجلوبة (حتى تصريح واحد مميز في الجولة بلا تكرار ولا روابط خارجية)
  const publishedStatements = [];
  const wantStatement = options.includeStatements !== false && ctx.quotePool.length > 0;

  if (wantStatement) {
    const candidateQuotes = ctx.quotePool.filter((q) => !state.quotes[q.quoteKey]);
    const pick = candidateQuotes[0];
    if (pick) {
      const stPost = composeStatementPost(pick.text);
      const stRes = await publishPost(stPost, { chatId, dryRun });
      if (stRes.ok) {
        if (!dryRun) {
          state.quotes[pick.quoteKey] = nowMs;
          state.lastRunAt = new Date(nowMs).toISOString();
          persist();
        }
        publishedStatements.push({
          type: "statement",
          title: "تصريحات اللاعبين والمدربين",
          previewText: stPost.text,
          messageId: stRes.messageId || null,
        });
      }
    }
  }

  const allItems = [...combinedItems, ...publishedStatements];
  const newsPublishedCount = (newsRes.items || []).length;

  return {
    ok: newsRes.ok !== false && matchResult.ok !== false,
    type: newsPublishedCount ? "news" : (allItems.length ? "live" : "none"),
    count: allItems.length,
    newsCount: newsPublishedCount,
    videosCount: videoResult.goalVideosCount + videoResult.exclusiveVideosCount || videoResult.items.length || 0,
    goalVideosCount: videoResult.goalVideosCount || 0,
    exclusiveVideosCount: videoResult.exclusiveVideosCount || 0,
    lineupsCount: matchResult.lineupsCount || 0,
    liveCount: matchResult.liveCount || 0,
    officialLiveCount: officialLiveResult.count || 0,
    officialLiveItems: officialLiveResult.items || [],
    growthWelcomeCount: growthResult.welcomeCount || 0,
    growthPollCount: growthResult.pollCount || 0,
    sponsoredAdCount: adResult.count || 0,
    statementsCount: publishedStatements.length,
    items: allItems,
    newsItems: newsRes.items || [],
    feedStats: Array.isArray(newsRes.feedStats) ? newsRes.feedStats : [],
    title: allItems[0]?.title || "",
    previewText: allItems[0]?.previewText || "",
  };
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
    else if (arg === "--no-statements") out.includeStatements = false;
    else if (arg === "--skip-videos") out.skipVideos = true;
    else if (arg.startsWith("--ad=")) { out.adId = arg.slice(5); out.mode = "ad"; }
    else if (arg === "--ad") { out.adId = argv[++i] || ""; out.mode = "ad"; }
  }
  return out;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

const SUMMARY_TYPE_NAMES = {
  news: "أخبار الكرة العالمية كاملة داخل القناة",
  video: "فيديوهات الأهداف ومقاطع كروية أصلية داخل القناة",
  live: "التشكيلات وأحداث المباريات المباشرة",
  statement: "تصريحات اللاعبين والمدربين",
  tip: "تطوير مهارات اللاعب",
  article: "مقال من موقع المدرج",
  ad: "إعلان ممول متفق عليه",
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
