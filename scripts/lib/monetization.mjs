/**
 * نظام «الإعلانات والرعايات المدفوعة» لقناة Sport News (@SportNews2300)
 * ───────────────────────────────────────────────────────────────────
 * الغرض: تمكين صاحب القناة من الربح بالدينار الجزائري من رعايات وإعلانات مباشرة مع معلنين حقيقيين
 * (محلات رياضية، متاجر ملابس وأحذية كرة قدم، خدمات تجارية مشروعة...) بعد الاتفاق معهم واستلام المبلغ.
 *
 * كيف يعمل بأمان وصدق؟
 * - قائمة الإعلانات في ملف واحد واضح: content/channel-ads.json (مصفوفة عناصر؛ فارغة [] افتراضياً — لا نختلق إعلاناً ولا معلناً!).
 * - لا يُنشر تلقائياً أي إعلان ما لم تتحقق فيه كل الشروط معاً:
 *   1) approved === true (يعني صراحةً أن صاحب القناة وافق عليه بعد استلام ثمنه — المسودات approved:false لا تُنشر أبداً).
 *   2) publishAt محدد وصالح، والآن بعد الموعد وفي **نفس اليوم الجزائري** المحدد لها (لا يُنشر إعلان الغد ولا إعلان أمس الفائت أبداً!).
 *   3) في ساعات النهار والنشاط فقط (09:00 إلى 22:59 بتوقيت الجزائر — لا إعلانات ليلية تزعج المتابعين).
 *   4) إعلان ممول واحد كحد أقصى في اليوم الجزائري الواحد، مع فاصل لا يقل عن 10 ساعات بين أي إعلانين متتاليين.
 *   5) لم يُنشر نفس المعرف (ad.id) من قبل — يُحفظ في state.publishedAds ويُدمج عبر mergeStates (على فرع bot-state) سنة كاملة.
 * - وسم «📢 إعلان ممول» مدمج في كود الباني نفسه فلا يمكن إخفاؤه أو إزالته — احتراماً للمشتركين ولشروط الشفافية الإعلانية.
 * - فلتر محتوى صارم يرفض إعلانات المراهنات والمقامرة والكازينو، وروابط IPTV المقرصن، ورسائل «الربح المضمون» الاحتيالية،
 *   ولا يقبل إلا روابط https:// صالحة وقصيرة بما يكفي لأزرار تيليجرام (≤ 256 حرفاً).
 * - الإعلانات منشورة كرسائل مستقلة تماماً — لا تدخل في منشورات الأخبار ولا في قوالبها ولا في عداد newsCount أبداً.
 * - في dryRun تُعيد معاينة فقط بلا استدعاء تيليجرام ولا تعديل state ولا استدعاء persist.
 * - إن أخطأ المستخدم في فاصلة داخل JSON عند التعديل من الهاتف، لا يتعطل محرك الأخبار: تُقرأ قائمة فارغة مع طباعة تنبيه هادئ.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { DEFAULT_CHAT_ID, telegramApi, escapeHtml } from "./telegram-common.mjs";

const HERE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ADS_FILE = path.resolve(HERE_DIR, "../../content/channel-ads.json");

export const AD_MEMORY_MS = 365 * 24 * 60 * 60 * 1000; // سنة كاملة في الذاكرة — نفس الإعلان لا يُنشر مرتين أبداً
export const DEFAULT_AD_GAP_MS = 10 * 60 * 60 * 1000; // فاصل لا يقل عن 10 ساعات بين أي إعلانين متتاليين (وإعلان واحد كحد أقصى في اليوم الجزائري)
export const DEFAULT_AD_WINDOW_MS = 15 * 60 * 60 * 1000; // نافذة تنفيذ مرنة في يوم الموعد نفسه فقط (لا يتأخر الإعلان ليوم الغد أبداً)
export const AD_MIN_TEXT_LENGTH = 20;
export const AD_MAX_TEXT_LENGTH = 700;
export const AD_MAX_BUTTON_URL_LENGTH = 256; // حد تيليجرام لروابط inline_keyboard

// كلمات المراهنات والمقامرة بالعربية (واضحة لا تتطابق مع «مراهق» لأن الحرف مختلف)
const AR_PROHIBITED_AD_RE = /مراهن|كازينو|مقامرة|القمار|آي\s*بي\s*تي\s*في|ربح\s*مضمون|ضمان\s*ربح|ضمان\s*أرباح|استثمار\s*مضمون|ثراء\s*سريع/i;
// مراهنات عالمية وكازينو بحدود أبجدية حتى لا يتطابق كجزء من كلمة عادية مثل alphabet
const LATIN_PROHIBITED_AD_RE = /(?:^|[^a-z0-9])(?:1xbet|melbet|mostbet|bet365|betway|betfair|parimatch|pinup|pin-up|casino|casinos|gambling|poker|iptv|smm\s*panel)(?:$|[^a-z0-9])/i;

export function isProhibitedAdContent(ad) {
  const combined = `${ad?.advertiser || ""} ${ad?.text || ""} ${ad?.url || ""}`;
  return AR_PROHIBITED_AD_RE.test(combined) || LATIN_PROHIBITED_AD_RE.test(combined);
}

function isValidHttpsUrl(u) {
  const s = String(u || "").trim();
  if (!s || !s.startsWith("https://") || s.length > AD_MAX_BUTTON_URL_LENGTH) return false;
  try {
    const parsed = new URL(s);
    return parsed.protocol === "https:" && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

/** يتحقق من بنية الإعلان ونظافته (تُستخدم عند إضافته كمسودة وعند نشره) */
export function validateAdShape(ad) {
  if (!ad || typeof ad !== "object") return { ok: false, reason: "not-object", label: "الإعلان ليس كائناً صالحاً" };
  const id = String(ad.id || "").trim();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,48})$/.test(id)) {
    return { ok: false, reason: "invalid-id", label: "المعرّف (id) يجب أن يكون بالإنجليزية الصغيرة والأرقام وعلامة - فقط (2–50 حرفاً، مثل shop-mca-1)" };
  }
  const text = String(ad.text || "").trim();
  if (text.length < AD_MIN_TEXT_LENGTH || text.length > AD_MAX_TEXT_LENGTH) {
    return { ok: false, reason: "invalid-text-length", label: `نص الإعلان يجب أن يكون بين ${AD_MIN_TEXT_LENGTH} و${AD_MAX_TEXT_LENGTH} حرفاً (الفعلي الآن ${text.length} حرفاً)` };
  }
  if (ad.advertiser !== undefined && ad.advertiser !== "" && String(ad.advertiser).trim().length > 60) {
    return { ok: false, reason: "advertiser-too-long", label: "اسم المعلن طويل جداً (الحد 60 حرفاً)" };
  }
  if (ad.buttonText !== undefined && ad.buttonText !== "" && String(ad.buttonText).trim().length > 32) {
    return { ok: false, reason: "button-text-too-long", label: "نص زر الإعلان يجب ألا يتجاوز 32 حرفاً" };
  }
  if (ad.url !== undefined && String(ad.url || "").trim() !== "") {
    if (!isValidHttpsUrl(ad.url)) {
      return { ok: false, reason: "invalid-url", label: `رابط المعلن يجب أن يبدأ بـ https:// ويكون صالحاً وطوله ≤ ${AD_MAX_BUTTON_URL_LENGTH} حرفاً` };
    }
  }
  if (ad.publishAt !== undefined && String(ad.publishAt || "").trim() !== "") {
    if (!Number.isFinite(Date.parse(String(ad.publishAt)))) {
      return { ok: false, reason: "invalid-publish-at", label: "تاريخ النشر publishAt غير صالح (مثال صحيح: 2026-12-25T20:30:00+01:00)" };
    }
  }
  if (isProhibitedAdContent(ad)) {
    return {
      ok: false,
      reason: "prohibited-ad",
      label: "محتوى الإعلان مرفوض: لا ننشر إعلانات مراهنات أو مقامرة أو كازينو أو IPTV مقرصن أو وعود «الربح المضمون» (لحماية المشتركين وسمعة القناة وشروط تيليجرام)",
    };
  }
  return { ok: true, reason: "ok", label: "صالح" };
}

/** الإعلان الذي يُنشر فعلياً: صالح البنية + approved:true صريحاً (مسودات غير المدفوع/غير الموافق عليه لا تمر) */
export function validateSponsoredAd(ad) {
  const base = validateAdShape(ad);
  if (!base.ok) return base;
  if (ad.approved !== true) {
    return { ok: false, reason: "not-approved", label: `الإعلان (${ad.id}) ما زال مسودة (approved ليست true) — لا يُنشر إلا بعد تأكيد استلام ثمنه والموافقة عليه` };
  }
  return { ok: true, reason: "ok", label: "جاهز للنشر" };
}

/**
 * يحول إدخالاً مبسطاً مثل "2026-12-25 20:30" إلى توقيت ISO بتوقيت الجزائر (UTC+1 ثابت) "2026-12-25T20:30:00+01:00".
 * ويقبل أيضاً ISO كاملاً فيه منطقة توقيت واضحة.
 */
export function parseAlgiersTimeInput(input) {
  const s = String(input || "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    const [, y, mo, d, h, mi] = m;
    const ss = m[6] || "00";
    const moN = Number(mo), dN = Number(d), hN = Number(h), miN = Number(mi);
    if (moN < 1 || moN > 12 || dN < 1 || dN > 31 || hN > 23 || miN > 59) return null;
    const iso = `${y}-${mo}-${d}T${h}:${mi}:${ss}+01:00`;
    return Number.isFinite(Date.parse(iso)) ? iso : null;
  }
  // ISO كامل بمنطقة زمنية صريحة
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) && /(?:Z|[+-]\d{2}:\d{2})$/.test(s) && Number.isFinite(Date.parse(s))) {
    return s;
  }
  return null;
}

/** يبني الرسالة الممولة المستقلة — وسم «إعلان ممول» إلزامي داخل الدالة ولا يمكن تجاوزه */
export function composeSponsoredAdPost(ad) {
  const cleanText = String(ad.text || "").trim().slice(0, AD_MAX_TEXT_LENGTH);
  const advertiser = String(ad.advertiser || "").trim().slice(0, 60);

  const lines = [`📢 <b>إعلان ممول</b>`, "", escapeHtml(cleanText)];
  if (advertiser) lines.push("", `<i>المُعلن: ${escapeHtml(advertiser)}</i>`);
  const htmlText = lines.join("\n");

  const payload = {
    text: htmlText,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: ad.showLinkPreview !== true },
  };
  if (ad.url && isValidHttpsUrl(ad.url)) {
    const btnLabel = String(ad.buttonText || "للتفاصيل والتواصل 👈").trim().slice(0, 32) || "للتفاصيل";
    payload.reply_markup = {
      inline_keyboard: [[{ text: btnLabel, url: String(ad.url).trim() }]],
    };
  }
  return {
    text: htmlText,
    plainPreview: htmlText.replace(/<[^>]+>/g, "").replace(/\n{3,}/g, "\n\n"),
    payload,
    hasButton: Boolean(payload.reply_markup),
  };
}

/** قراءة متسامحة للمحرك أثناء الجولات التلقائية: أي خطأ JSON يُحذَّر منه ولا يوقف أخبار القناة */
export function loadSponsoredAds(filePath = DEFAULT_ADS_FILE) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return [];
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.ads)) return raw.ads;
    return [];
  } catch (err) {
    console.log(`تنبيه ملف الإعلانات الممولة (لم يُنشر أي إعلان ولن يتوقف نشر الأخبار): تعذّر قراءة JSON (${String(err?.message || err).slice(0, 100)}) — تأكد من سلامة الفواصل والأقواس.`);
    return [];
  }
}

/** قراءة صارمة لأوامر التحرير (حتى لا نكتب فوق ملف يحتوي خطأ كتابة فنضيع إعلانات المستخدم!) */
function readAdsForEdit(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const rawText = fs.readFileSync(filePath, "utf8").trim();
  if (!rawText) return [];
  const raw = JSON.parse(rawText);
  if (!Array.isArray(raw)) throw new Error(`ملف الإعلانات (${filePath}) يجب أن يكون مصفوفة JSON تبدأ بـ [ وتنتهي بـ ].`);
  return raw;
}

function writeAdsFile(filePath, list) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(list, null, 2) + "\n", "utf8");
}

/** إضافة مسودة إعلان جديد — افتراضياً approved:false حتى تستلم المال وتمرّر أمر approve! */
export function addSponsoredAdDraft(filePath, fields = {}) {
  const list = readAdsForEdit(filePath);
  const id = String(fields.id || "").trim().toLowerCase();
  if (list.some((x) => String(x?.id || "") === id)) {
    throw new Error(`المعرّف «${id}» موجود مسبقاً في ملف الإعلانات — اختر id مختلفاً حتى لا تختلط الإعلانات.`);
  }
  let publishAt;
  if (fields.at !== undefined && fields.at !== null && String(fields.at).trim() !== "") {
    publishAt = parseAlgiersTimeInput(fields.at);
    if (!publishAt) {
      throw new Error(`صيغة التاريخ والساعة غير صحيحة في «${fields.at}». اكتبها هكذا: 2026-12-25 20:30 (بتوقيت الجزائر) أو بصيغة ISO كاملة.`);
    }
  }

  const entry = { id };
  if (fields.advertiser && String(fields.advertiser).trim()) entry.advertiser = String(fields.advertiser).trim().slice(0, 60);
  entry.text = String(fields.text || "").trim();
  if (fields.url && String(fields.url).trim()) entry.url = String(fields.url).trim();
  if (fields.buttonText && String(fields.buttonText).trim()) entry.buttonText = String(fields.buttonText).trim().slice(0, 32);
  if (publishAt) entry.publishAt = publishAt;
  entry.approved = fields.approved === true;
  if (fields.priceDzd !== undefined && fields.priceDzd !== "" && Number.isFinite(Number(fields.priceDzd))) {
    entry.priceDzd = Math.max(0, Math.round(Number(fields.priceDzd)));
  }

  const check = validateAdShape(entry);
  if (!check.ok) throw new Error(check.label);

  list.push(entry);
  writeAdsFile(filePath, list);
  return entry;
}

/** اعتماد إعلان للنشر بعد التأكد من صلاحيته ونظافته (أو سحب الاعتماد عنه قبل نشره) */
export function setSponsoredAdApproved(filePath, idInput, approved = true) {
  const list = readAdsForEdit(filePath);
  const id = String(idInput || "").trim().toLowerCase();
  const entry = list.find((x) => String(x?.id || "") === id);
  if (!entry) throw new Error(`لم أجد إعلاناً بالمعرّف «${id}» في الملف. استعمل الأمر list لرؤية المعرفات المسجلة.`);

  if (approved) {
    const next = { ...entry, approved: true };
    const check = validateSponsoredAd(next);
    if (!check.ok) throw new Error(`تعذّر اعتماد الإعلان: ${check.label}`);
    entry.approved = true;
  } else {
    entry.approved = false;
  }
  writeAdsFile(filePath, list);
  return entry;
}

/** حذف إعلان من القائمة قبل نشره (للإلغاء) */
export function removeSponsoredAdDraft(filePath, idInput) {
  const list = readAdsForEdit(filePath);
  const id = String(idInput || "").trim().toLowerCase();
  const idx = list.findIndex((x) => String(x?.id || "") === id);
  if (idx === -1) throw new Error(`لم أجد إعلاناً بالمعرّف «${id}» في الملف.`);
  const [removed] = list.splice(idx, 1);
  writeAdsFile(filePath, list);
  return removed;
}

/**
 * حاسبة تسعير استرشادية صادقة بالدينار الجزائري مبنية على متوسط المشاهدات الفعلية خلال 24 ساعة (وليس عدد المشتركين فقط).
 * المشاهدات تُدخلها أنت من عدّاد 👁 أسفل منشورات قناتك في تيليجرام — لا نختلق أرقاماً ولا نعد بأرباح مضمونة.
 */
export function computeAdRateCard({ views24h = 0, members = 0 } = {}) {
  let views = Math.max(0, Math.floor(Number(views24h) || 0));
  let estimatedFromMembers = false;
  if (!views && Number(members) > 0) {
    views = Math.max(1, Math.round(Number(members) * 0.2));
    estimatedFromMembers = true;
  }

  let tier;
  if (views < 100) {
    tier = { tierKey: "starter", labelAr: "باقة الانطلاق (قناة صاعدة)", minDzd: 300, maxDzd: 800, suggestedDzd: 500 };
  } else if (views < 500) {
    tier = { tierKey: "growth-1", labelAr: "باقة الحضور المحلي", minDzd: 800, maxDzd: 2000, suggestedDzd: 1200 };
  } else if (views < 1500) {
    tier = { tierKey: "growth-2", labelAr: "باقة الجماهير الناشطة", minDzd: 2000, maxDzd: 4500, suggestedDzd: 3000 };
  } else if (views < 5000) {
    tier = { tierKey: "pro", labelAr: "باقة القمم الجماهيرية", minDzd: 4500, maxDzd: 10000, suggestedDzd: 6500 };
  } else {
    tier = {
      tierKey: "vip",
      labelAr: "باقة الوصول الواسع",
      minDzd: 10000,
      maxDzd: Math.max(12000, views * 3),
      suggestedDzd: Math.max(12500, Math.round(views * 2.5)),
    };
  }

  const threePostsDzd = Math.round((tier.suggestedDzd * 3 * 0.85) / 50) * 50;
  return {
    ...tier,
    viewsBasis: views,
    estimatedFromMembers,
    currency: "DZD",
    threePostsPackageDzd: threePostsDzd,
    mathOnlyMonthlyExample4AdsDzd: tier.suggestedDzd * 4,
  };
}

function getAlgiersDayKeyMonetize(ms) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Africa/Algiers",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(ms));
    const y = parts.find((p) => p.type === "year")?.value || "1970";
    const m = parts.find((p) => p.type === "month")?.value || "01";
    const d = parts.find((p) => p.type === "day")?.value || "01";
    return `${y}-${m}-${d}`;
  } catch {
    return new Date(ms + 60 * 60 * 1000).toISOString().slice(0, 10);
  }
}

function getAlgiersHourMonetize(ms) {
  try {
    const s = new Intl.DateTimeFormat("en-US", {
      timeZone: "Africa/Algiers",
      hour: "numeric",
      hour12: false,
    }).format(new Date(ms));
    return Number(s) % 24;
  } catch {
    return (new Date(ms).getUTCHours() + 1) % 24;
  }
}

/**
 * ينفّذ نشر الإعلانات المدفوعة المستحقة (من المجدول تلقائياً) أو إعلاناً محدداً في الوضع اليدوي (manual: true).
 * في الوضع اليدوي (mode=ad في runAutopost) تُتخطّى فقط ساعة النهار وقاعدة إعلان واحد في اليوم وpublishAt —
 * أما approved:true وقبول المحتوى ومنع المراهنات ومنع تكرار id المنشور فلا يتجاوزها أي وضع أبداً!
 */
export async function runSponsoredAds(ctx = {}, options = {}) {
  const state = ctx.state || {};
  const nowMs = Number(ctx.nowMs || Date.now());
  const chatId = String(ctx.chatId || "").trim() || (process.env.TELEGRAM_CHAT_ID || "").trim() || DEFAULT_CHAT_ID;
  const dryRun = Boolean(ctx.dryRun);
  const persist = typeof ctx.persist === "function" ? ctx.persist : () => {};

  const out = { ok: true, count: 0, items: [], notes: [] };
  const allAds = Array.isArray(options.ads) ? options.ads : loadSponsoredAds(options.adsFile || DEFAULT_ADS_FILE);
  const manual = Boolean(options.manual || options.forceAdId || options.adId);
  const forceAdId = String(options.forceAdId || options.adId || "").trim().toLowerCase();

  // دالة خروج موحّدة تضمن أن ok تعبّر بصدق عن النتيجة:
  // - في الوضع اليدوي مع معرّف محدد: ok=true فقط إذا أُرسل فعلاً (أو نجحت معاينته في dryRun)، وإلا false مع أسباب notes الواضحة.
  // - في الوضع المجدول التلقائي: عدم وجود إعلان متاح الآن أمر طبيعي وليس خطأً (ok=true ولا نوقف جولات الأخبار).
  const finish = (o) => {
    o.ok = manual ? (forceAdId ? o.count > 0 : true) : true;
    return o;
  };

  if (!allAds.length) {
    if (manual && forceAdId) out.notes.push(`لم أجد أي إعلان بالمعرّف «${forceAdId}» في ملف الإعلانات. تأكد من الـid عبر الأمر list.`);
    return finish(out);
  }

  const sentMap = state.publishedAds && typeof state.publishedAds === "object" ? state.publishedAds : {};
  const callApi = typeof options.apiFn === "function"
    ? options.apiFn
    : (method, payload, opts) => telegramApi(method, payload, opts);

  let candidates = [];

  if (manual) {
    candidates = allAds
      .filter((ad) => ad && (!forceAdId || String(ad.id || "").trim().toLowerCase() === forceAdId))
      .map((ad) => ({ ad, check: validateSponsoredAd(ad) }))
      .filter(({ ad, check }) => {
        if (!check.ok) {
          out.notes.push(`${ad?.id || "?"}: ${check.label}`);
          console.log(`إعلان ممول (لم يُنشر): ${ad?.id || "?"} — ${check.label}`);
          return false;
        }
        if (sentMap[ad.id]) {
          out.notes.push(`${ad.id}: هذا الإعلان سبق نشره فلا يتكرر`);
          return false;
        }
        return true;
      })
      .sort((a, b) => (Date.parse(a.ad.publishAt || "") || 0) - (Date.parse(b.ad.publishAt || "") || 0));
  } else {
    // الوضع المجدول التلقائي داخل جولات الأخبار الحية:
    const algiersHour = getAlgiersHourMonetize(nowMs);
    if (algiersHour < 9 || algiersHour >= 23) return finish(out); // ليلاً هدوء تام

    const todayAlgiers = getAlgiersDayKeyMonetize(nowMs);
    const sentTimes = Object.values(sentMap).map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0);
    // «إعلان واحد يومياً كحد أقصى» يوماً بيوم الجزائر (فلا يُنشر إعلانان في نفس اليوم أبداً)
    if (sentTimes.some((ts) => getAlgiersDayKeyMonetize(ts) === todayAlgiers)) return finish(out);

    const minGapMs = Number.isFinite(Number(options.minGapMs)) ? Math.max(0, Number(options.minGapMs)) : DEFAULT_AD_GAP_MS;
    const lastAdAt = sentTimes.length ? Math.max(...sentTimes) : 0;
    if (lastAdAt && nowMs - lastAdAt < minGapMs) return finish(out);

    const windowMs = Number.isFinite(Number(options.windowMs)) ? Math.max(60000, Number(options.windowMs)) : DEFAULT_AD_WINDOW_MS;
    candidates = allAds
      .map((ad) => ({ ad, check: validateSponsoredAd(ad), pubMs: Date.parse(String(ad?.publishAt || "")) }))
      .filter(({ ad, check, pubMs }) =>
        check.ok &&
        ad &&
        ad.publishAt &&
        Number.isFinite(pubMs) &&
        !sentMap[ad.id] &&
        pubMs <= nowMs &&
        getAlgiersDayKeyMonetize(pubMs) === todayAlgiers &&
        nowMs - pubMs <= windowMs
      )
      .sort((a, b) => a.pubMs - b.pubMs);
  }

  // إعلان مدفوع واحد كحد أقصى في الجولة الواحدة — هدوء القناة أهم من التكديس
  const chosen = candidates.length ? candidates[0].ad : null;
  if (!chosen) {
    if (manual && !forceAdId && allAds.length > 0) out.notes.push("لا يوجد حالياً إعلان جديد معتمد (approved:true) ولم يُنشر سابقاً لإرساله.");
    return finish(out);
  }

  const post = composeSponsoredAdPost(chosen);
  const payload = { chat_id: chatId, ...post.payload };

  if (dryRun) {
    out.count = 1;
    out.items.push({
      type: "ad",
      id: chosen.id,
      title: `معاينة إعلان ممول (${chosen.id})`,
      previewText: post.plainPreview,
      htmlText: post.text,
      messageId: null,
    });
    return finish(out);
  }

  let res;
  try {
    res = await callApi("sendMessage", payload);
  } catch (err) {
    res = { ok: false, description: String(err?.message || err) };
  }

  if (res && res.ok) {
    if (!state.publishedAds || typeof state.publishedAds !== "object") state.publishedAds = {};
    state.publishedAds[chosen.id] = nowMs;
    state.lastRunAt = new Date(nowMs).toISOString();
    out.count = 1;
    out.items.push({
      type: "ad",
      id: chosen.id,
      title: `إعلان ممول (${chosen.id})`,
      previewText: post.plainPreview,
      messageId: Number(res.data?.message_id || 0) || null,
    });
    try { persist(); } catch { /* خطأ حفظ محلي لا يُعيد إرسال المنشور ولا يوقف الجولة */ }
    console.log(`تم نشر الإعلان الممول المعتمد (${chosen.id}) — message_id=${out.items[0].messageId || ""}`);
  } else {
    const errMsg = String(res?.description || "سبب غير معروف").slice(0, 160);
    out.notes.push(`تعذّر إرسال «${chosen.id}» إلى تيليجرام: ${errMsg}`);
    console.log(`تنبيه إعلان ممول: تعذّر إرسال «${chosen.id}» (${errMsg}) — لم يُحفظ في الذاكرة وسنحاول ضمن نافذته إن بقي لها وقت.`);
  }

  return finish(out);
}

/* ───────────── اشتراكات قناة VIP فرعية خاصة بالنجوم (Star Subscriptions) ─────────────
 * حقيقة تقنية موثقة من Bot API:
 * - createChatSubscriptionInviteLink ينشئ رابط دخول شهري بالنجوم (subscription_period = 2592000 ثانية = 30 يوماً دائماً،
 *   وsubscription_price من 1 إلى 10000 نجمة، ويتطلب صلاحية المشرف can_invite_users).
 * - تيليجرام نفسه هو من يدير الدفع الشهري: يحصّل النجوم من المشترك عند الدخول ويجدد له كل 30 يوماً ويزيله إذا لم يجدد —
 *   أي لا يحتاج إلى خادم webhook على مدار الساعة (بخلاف فواتير sendInvoice الخاصة بالبوتات)!
 * - لا يصلح لهذا إلا **قناة خاصة** لا يدخلها أحد مجاناً عبر معرّف عام؛ لذلك نمنع استعماله على القناة العامة الرئيسية (@SportNews2300)
 *   تماماً لكي لا تفقد أهلية إعلانات تيليجرام ولا نموّها الجماهيري المفتوح!
 */
export const STAR_SUBSCRIPTION_PERIOD_SEC = 2592000; // 30 يوماً — ثابت إجباري في Bot API
export const MIN_STAR_SUBSCRIPTION_PRICE = 1;
export const MAX_STAR_SUBSCRIPTION_PRICE = 10000;

export function validateStarSubscriptionInput(input = {}) {
  const chatId = String(input.chatId || "").trim();
  if (!chatId) {
    return { ok: false, reason: "missing-chat", label: "حدّد معرّف أو يوزرنيم القناة الفرعية الخاصة التي أنشأتها (مثلاً @AlMudrajPlusDz أو -100xxxxxxxxxx)." };
  }
  const normalizedChat = chatId.replace(/^https?:\/\/t\.me\//i, "@").replace(/^t\.me\//i, "@").replace(/^@?/, "@").toLowerCase();
  if (normalizedChat === DEFAULT_CHAT_ID.toLowerCase()) {
    return {
      ok: false,
      reason: "main-public-channel-protected",
      label: "حماية لقناتك الرئيسية: ممنوع إنشاء اشتراك مدفوع على @SportNews2300 لأنها قناة أخبار عامة مجانية ويجب أن تبقى عامة ومفتوحة لتفعيل إعلانات تيليجرام مستقبلاً. أنشئ قناة خاصة فرعية جديدة للمشتركين المميزين ومرّر معرّفها هنا.",
    };
  }

  const priceRaw = Number(input.priceStars);
  if (!Number.isInteger(priceRaw) || priceRaw < MIN_STAR_SUBSCRIPTION_PRICE || priceRaw > MAX_STAR_SUBSCRIPTION_PRICE) {
    return { ok: false, reason: "invalid-price", label: `سعر الاشتراك الشهري يجب أن يكون عدداً صحيحاً من ${MIN_STAR_SUBSCRIPTION_PRICE} إلى ${MAX_STAR_SUBSCRIPTION_PRICE} نجمة Star (مثلاً 100 نجمة).` };
  }

  const name = String(input.name || "").trim();
  if (name.length > 32) {
    return { ok: false, reason: "name-too-long", label: "اسم رابط الاشتراك يجب ألا يتجاوز 32 حرفاً." };
  }
  return { ok: true, reason: "ok", label: "صالح" };
}

/**
 * ينشئ رابط اشتراك شهري بالنجوم لقناة خاصة فرعية (استدعاء يدوي صريح فقط — لا يعمل تلقائياً أبداً).
 * dryRun: يعرض الحمولة التي سترسلها دون أي استدعاء API.
 */
export async function createStarSubscriptionLink(input = {}, options = {}) {
  const v = validateStarSubscriptionInput(input);
  if (!v.ok) return { ok: false, error: v.label, reason: v.reason };

  const chatId = String(input.chatId).trim();
  const priceStars = Number(input.priceStars);
  const name = String(input.name || "").trim();

  const payload = {
    chat_id: chatId,
    subscription_period: STAR_SUBSCRIPTION_PERIOD_SEC,
    subscription_price: priceStars,
  };
  if (name) payload.name = name;

  if (options.dryRun) {
    return { ok: true, dryRun: true, payload, previewOnly: true };
  }

  const callApi = typeof options.apiFn === "function"
    ? options.apiFn
    : (method, p) => telegramApi(method, p);

  let res;
  try {
    res = await callApi("createChatSubscriptionInviteLink", payload);
  } catch (err) {
    return { ok: false, error: `تعذّر الاتصال بخادم تيليجرام: ${String(err?.message || err).slice(0, 150)}` };
  }

  if (res && res.ok && res.data && res.data.invite_link) {
    return {
      ok: true,
      inviteLink: String(res.data.invite_link),
      subscriptionPeriodSec: STAR_SUBSCRIPTION_PERIOD_SEC,
      subscriptionPriceStars: priceStars,
      chatId,
    };
  }

  const desc = String(res?.description || "رفض تيليجرام إنشاء الرابط (تأكد أن البوت مشرف بصلاحية دعوة المستخدمين في قناة خاصة).").slice(0, 200);
  const low = desc.toLowerCase();
  let hint = "";
  if (low.includes("invite_users") || low.includes("not enough rights") || low.includes("enough_rights") || low.includes("not_member") || low.includes("chat_admin") || low.includes("administrator") || low.includes("admin rights")) {
    hint = "الحل: أضف البوت الموجود توكنه في TELEGRAM_BOT_TOKEN مشرفاً داخل تلك القناة الخاصة الفرعية وفعّل له صلاحية «دعوة المستخدمين / Invite Users» ثم أعد الأمر.";
  } else if (low.includes("private") || low.includes("chat_type") || low.includes("channel_invalid")) {
    hint = "الحل: تأكد أن المعرف يخص قناة خاصة (Private) أنت مالكها أو مشرف فيها — رابط الاشتراك لا معنى له في قناة عامة يدخلها الجميع مجاناً.";
  }

  return { ok: false, error: desc, hint };
}
