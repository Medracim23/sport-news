#!/usr/bin/env node
/**
 * النشر التلقائي الدائم الذكي لقناة «Sport News» (@SportNews2300)
 * يعمل مجاناً عبر GitHub Actions في أوقات ثابتة (بتوقيت الجزائر):
 *   • صباحاً (~09:00): أخبار الكرة الجزائرية والأفريقية والعالمية المختارة من مصادر حقيقية بالعربية.
 *   • عصراً (~17:00): تطوير المهارات وملاعب الجول واللياقة والتكتيك (نصائح أصلية دائمة الصلاحية).
 *   • مساءً (~21:00): مقال مميز من موقع «المدرج» (almudraj.pages.dev) لتوجيه زوار حقيقيين للموقع.
 *
 * ضمانات الجودة:
 * - يرسل منشوراً واحداً فقط في كل دورة (بحد أقصى 3 منشورات مجدولة في اليوم — بلا إغراق ولا تزعج للمشتركين).
 * - لا ينشر السياسة أو الحوادث أو كرة اليد أو الملاكمة، ولا يقبل عناوين غير عربية.
 * - يتذكر الروابط والعناوين التي أُرسلت فلا يكرر نفس الخبر حتى لو نشرته جريدتان مختلفتان.
 * - لا يعيد نشر معاينات المباريات القديمة بعد انقضاء يوم مباراتها (مثل «مباراة اليوم» لتاريخ فائت).
 * - لا يستدعي مواقع إضافية إلا عند الحاجة، ويخزّن ذاكرته في ملف JSON يحفظه GitHub بمعزل عن main.
 *
 * الاستخدام:
 *   node scripts/telegram-autopost.mjs                       # يختار تلقائياً حسب ساعة الجزائر
 *   node scripts/telegram-autopost.mjs --mode=news           # خبر رياضي من المصادر الآن
 *   node scripts/telegram-autopost.mjs --mode=tip            # نصيحة تطوير مهارات الآن
 *   node scripts/telegram-autopost.mjs --mode=article        # مقال من موقع المدرج الآن
 *   node scripts/telegram-autopost.mjs --article=my-slug     # إرسال مقال محدد فوراً
 *   node scripts/telegram-autopost.mjs --dry-run             # معاينة دون إرسال ودون تغيير الذاكرة
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_CHAT_ID,
  DEFAULT_SITE_URL,
  classifyFootballItem,
  composeArticlePost,
  composeNewsPost,
  composeTipPost,
  loadSiteArticles,
  parseRssFeed,
  publishPost,
  titlesSimilar,
} from "./lib/telegram-common.mjs";

/* ───────────── الإعدادات العامة القابلة للتعديل بسهولة ───────────── */

export const RSS_SOURCES = [
  { url: "https://www.france24.com/ar/sport/rss", source: "فرانس24" },
  { url: "https://www.ennaharonline.com/feed/", source: "النهار أونلاين" },
  { url: "https://www.echoroukonline.com/feed/", source: "الشروق أونلاين" },
];

const DAY_MS = 24 * 60 * 60 * 1000;
export const NEWS_MAX_AGE_HOURS = 42; // نافذة الأخبار الحديثة (لا نشر لأخبار قديمة!)
export const NEWS_MEMORY_DAYS = 45; // مدة تذكر الأخبار لمنع إعادة نشرها (بالأيام)
const MAX_TITLES_MEMORY = 700; // سقف لعدد عناوين الذاكرة ليظل ملف الحالة صغيراً وسريعاً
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
          if (!item.sourceName || item.sourceName === "المصدر الرياضي") item.sourceName = src.source;
          results.push({ ...item, feedUrl: src.url });
        }
        console.log(`تمت قراءة ${parsed.length} خبراً من «${src.source}».`);
      } catch (err) {
        console.log(`تنبيه (لا يوقف العمل): تعذّر جلب تغذية «${src.source}» — ${err.message}.`);
      }
    })
  );

  return results;
}

export function getEligibleNews(rawItems, state, nowMs) {
  const seenCandidates = [];
  const scored = [];

  for (const item of rawItems) {
    if (!Number.isFinite(item.timestamp)) continue; // لا ننشر خبراً بلا تاريخ ميلاد واضح

    const ageMs = nowMs - item.timestamp;
    // نرفض الأخبار الأقدم من نافذة الأخبار أو ذات التواريخ الغريبة في المستقبل
    if (ageMs > NEWS_MAX_AGE_HOURS * 60 * 60 * 1000 || ageMs < -3 * 60 * 60 * 1000) continue;

    if (state.sentNews[item.canonicalLink]) continue;

    const cls = classifyFootballItem(item);
    if (!cls.ok) continue;

    // تجنّب نفس الخبر الذي أُرسل من قبل بصياغة أخرى من نفس الصحيفة أو غيرها
    if (state.sentNewsTitles.some((entry) => titlesSimilar(entry.title, item.title))) continue;
    if (seenCandidates.some((c) => titlesSimilar(c.title, item.title))) continue;

    seenCandidates.push(item);
    scored.push({
      ...item,
      bucket: cls.bucket,
      priority: cls.score,
    });
  }

  scored.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.timestamp - a.timestamp; // الأحدث أولاً عند التساوي
  });

  return scored;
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

export function preferredOrderForHour(hour) {
  // بتوقيت الجزائر: 9 صباحاً أخبار • 17 عصراً تطوير مهارات • 21 مساءً مقالات الموقع
  if (hour >= 5 && hour < 13) return ["news", "article", "tip"];
  if (hour >= 13 && hour < 20) return ["tip", "news", "article"];
  return ["article", "news", "tip"];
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
    const candidates = getEligibleNews(rawItems, state, nowMs);
    if (candidates.length === 0) {
      console.log("لا توجد أخبار كرة قدم جديدة غير منشورة حالياً ضمن آخر 42 ساعة (قد تكون كلها منشورة سابقاً).");
      return null;
    }
    const chosen = candidates[0];
    const post = composeNewsPost(chosen);
    console.log(`المرشح للنشر (أخبار — أولوية ${chosen.priority} — ${chosen.bucket}): ${chosen.title}`);
    const res = await publishPost(post, { chatId, dryRun });
    if (!res.ok) {
      console.error(`تعذّر إرسال خبر «${chosen.title}»: ${res.description}`);
      return { ok: false, error: res.description };
    }
    console.log(dryRun ? `معاينة (لم يُرسل فعلياً): ${post.caption}` : `تم النشر بنجاح (${res.method} #${res.messageId || ""}): ${chosen.title}`);
    if (!dryRun) {
      state.sentNews[chosen.canonicalLink] = nowMs;
      state.sentNewsTitles.push({ title: chosen.title, ts: nowMs });
      state.lastRunAt = new Date(nowMs).toISOString();
      persist();
    }
    return { ok: true, type: "news", title: chosen.title, previewText: post.text, imageUrl: post.imageUrl || "" };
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
  let order = [];
  if (forceSlug) {
    order = ["article"];
  } else {
    const mode = (options.mode || "auto").trim();
    if (mode === "news" || mode === "tip" || mode === "article") {
      const others = ["news", "tip", "article"].filter((m) => m !== mode);
      order = [mode, ...others];
    } else {
      order = preferredOrderForHour(getAlgiersHour(nowMs));
    }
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
    if (res?.ok) {
      // إبقاء مقالاً محدداً بطلبه فقط دون أي محاولة إضافية
      return res;
    }
    if (res && !res.ok && (forceSlug || order.length === 1)) {
      return res;
    }
    // إذا فشل إرسال خبر بسبب رفض تيليجرام (مثل خطأ في البوت)، نجرب النوع التالي فقط في حال كانت المشكلة في محتوى المنشور
    if (res && !res.ok) {
      if (/chat not found|Forbidden|bot was blocked|401|Unauthorized/i.test(res.error || "")) {
        console.error("خطأ صلاحيات البوت نفسه — سنوقف المحاولة الآن حتى تُصلح صلاحية المشرف للبوت.");
        return res;
      }
      console.log(`سننتقل لمصدر محتوى آخر بدل إزعاج القناة بمشكلة تقنية واحدة...`);
    }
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
  }
  return out;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

const SUMMARY_TYPE_NAMES = { news: "أخبار كرة قدم حية", tip: "تطوير مهارات اللاعب", article: "مقال من موقع المدرج" };

function reportRunToGithub(res, dryRun) {
  const isDry = dryRun || (res && res.dryRun);
  if (process.env.GITHUB_STEP_SUMMARY && res) {
    const lines = [];
    if (!res.ok) {
      lines.push(`## ⚠️ تعذّر نشر المنشور`);
      lines.push("");
      lines.push("السبب باختصار: تأكد أنك أضفت البوت كمشرف في القناة مع صلاحية «نشر الرسائل»، وأنك وضعت الرمز الصحيح في سر GitHub باسم `TELEGRAM_BOT_TOKEN`.");
    } else if (res.type === "none") {
      lines.push(`## ℹ️ القناة بقيت هادئة هذه الدورة (لا يوجد محتوى جديد غير منشور سابقاً)`);
    } else {
      lines.push(isDry ? `## 🧪 تجربة آمنة ناجحة — هذا هو المنشور الذي سينزل في قناتك (لم يُرسل بعد الآن)` : `## ✅ تم إرسال المنشور إلى قناة Sport News بنجاح!`);
      lines.push("");
      lines.push(`**نوع المنشور:** ${SUMMARY_TYPE_NAMES[res.type] || res.type}`);
      lines.push("");
      if (res.previewText) {
        const plainPreview = String(res.previewText).replace(/<\/?b>/g, "**");
        lines.push("---");
        lines.push("");
        lines.push(plainPreview);
        lines.push("");
        lines.push("---");
      }
    }
    try {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n", "utf8");
    } catch {}
  }
  if (res && res.ok && res.type && res.type !== "none" && res.title) {
    const safeTitle = String(res.title).replace(/[\r\n]+/g, " ").slice(0, 160);
    const label = SUMMARY_TYPE_NAMES[res.type] || res.type;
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
      const msg = String(err?.message || err || "خطأ غير معروف");
      console.error(`❌ خطأ: ${msg}`.replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[مخفي]"));
      process.exit(1);
    }
  );
}
