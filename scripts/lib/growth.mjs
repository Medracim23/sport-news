/**
 * خدمة «نمو القناة العضوي ومجتمع المشجعين الجزائريين» (@SportNews2300)
 * ─────────────────────────────────────────────────────────────────────
 * ثلاث خدمات خفيفة وآمنة تعمل داخل runAutopost القائم دون تعديل أي workflow في GitHub:
 *
 * 1) رسالة ترحيبية واحدة مثبتة (Pinned Welcome):
 *    - تُرسل مرة واحدة فقط في تاريخ القناة (يُحفظ وقت الإرسال في state.growthWelcomeSentAt الدائم ويُدمج عبر mergeStates).
 *    - تحمل زراً واحداً «📲 شارك القناة مع أصدقائك» بنوع inline url يفتح قائمة المشاركة الأصلية داخل تيليجرام
 *      (https://t.me/share/url?url=...)، فتصل دعوة الانضمام لمجموعات ودردشات المتابعين بضغطة واحدة دون أي رابط خارجي.
 *    - تُثبّت عبر pinChatMessage بـ disable_notification:true (بلا إشعارات صوتية مزعجة)؛ وإن فشل التثبيت لغياب صلاحية
 *      can_pin_messages فلا نُعيد إرسال رسالة الترحيب أبداً ولا نُوقف البوت (لأن الرسالة نفسها وصلت فعلاً).
 *
 * 2) استطلاعات توقعات المباريات (sendPoll نوع regular وليس quiz):
 *    - مصادر المباريات حقيقية 100% ولا تُختلق أي مباراة ولا موعد ولا ساعة:
 *      أ) مباريات الرابطة الأولى الجزائرية الموثّقة في جداول مقالات الموقع (content/articles/*.md) المأخوذة من برمجة الرابطة
 *         الرسمية المنشورة في «الشروق» و«365Scores» (مثل ديربي اتحاد الجزائر × مولودية الجزائر يوم 25 ديسمبر 18:00
 *         وقمة بلوزداد × شبيبة القبائل يوم 22 ديسمبر 20:00). يُقرأ اليوم والساعة والفريقان من جدول المقال نفسه.
 *      ب) قمم البطولات الكبرى ودوري أبطال أفريقيا من جداول ESPN الرسمية الحية (state === "pre" فقط) عبر fetchScoreboardsForNow،
 *         ولا تُنتقى إلا القمم والمباريات الكبيرة أو مباريات أنديتنا في القارة (لا مباريات فرق مغمورة لا يتابعها الجمهور).
 *    - شروط صارمة لعدم إزعاج القناة:
 *      • استطلاع واحد كحد أقصى في كل جولة تشغيل.
 *      • فاصل زمني افتراضي 20 ساعة بين استطلاع وآخر (~استطلاع واحد في اليوم كحد أقصى!).
 *      • لا استطلاع إلا بين الساعة 09:00 و23:00 بتوقيت الجزائر (لا استطلاعات ليلية تضيع أصواتها).
 *      • لا استطلاع إلا لمباراة لم يبدأ وقتها بعد ويبقى لها ساعة على الأقل (نافذة 60 دقيقة حتى 5 أيام للرابطة الجزائرية،
 *        و36 ساعة لقمم أوروبا والعالم).
 *      • خيارات الاستطلاع ثلاثة عربية واضحة (الفريق الأول، تعادل، الفريق الثاني) وتُغلق تلقائياً عند موعد الانطلاق (close_date).
 *      • لا تكرار أبداً لنفس المباراة: مفتاح المباراة يُحفظ في state.growthPolls (يُدمج عبر mergeStates ويبقى 30 يوماً).
 *
 * 3) الأمان التام في المعاينة والاختبارات:
 *    - في dryRun: تُرجع الخدمة ما كانت ستفعله للمعاينة ولا تستدعي api.telegram.org ولا تعدّل state ولا تستدعي persist نهائياً.
 *    - لا تُضاف أعداد رسائل الترحيب أو الاستطلاعات إلى newsCount (تُرجع حقولها الخاصة growthWelcomeCount / growthPollCount).
 *    - كل استدعاءات تيليجرام تمر عبر telegramApi القائم (JSON فوق fetch) مع قبول apiFn للحقن في الاختبارات بلا شبكة.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_CHAT_ID,
  telegramApi,
} from "./telegram-common.mjs";
import {
  fetchScoreboardsForNow,
  teamArName,
  formatAlgiersTime,
  DAY_MS,
} from "./match-live.mjs";
import { LIVE_LEAGUES, normLookupKey } from "./football-dictionary.mjs";

export const CHANNEL_PUBLIC_URL = "https://t.me/SportNews2300";
export const CHANNEL_HANDLE = "@SportNews2300";

const HERE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ARTICLES_DIR = path.resolve(HERE_DIR, "../../content/articles");

export const DEFAULT_POLL_COOLDOWN_MS = 20 * 60 * 60 * 1000; // فاصل 20 ساعة ≈ استطلاع واحد يومياً كحد أقصى
export const DEFAULT_MIN_LEAD_MS = 60 * 60 * 1000; // قبل الانطلاق بساعة على الأقل
export const DEFAULT_MAX_LOCAL_LEAD_MS = 5 * DAY_MS; // حتى 5 أيام قبل قمة الرابطة الجزائرية
export const DEFAULT_MAX_ESPN_LEAD_MS = 36 * 60 * 60 * 1000; // حتى 36 ساعة قبل قمة عالمية كبيرة
export const POLL_MEMORY_MS = 30 * DAY_MS; // ذاكرة منع تكرار الاستطلاعات لنفس المباراة 30 يوماً

/** أندية الرابطة الجزائرية الأولى المعروفة — تُستخدم لضمان أن خبر المباراة المحلية هو فعلاً لمباراة أنديتنا */
const LIGUE1_CLUB_NAMES = [
  "مولودية الجزائر", "مولودية وهران", "اتحاد الجزائر", "شبيبة القبائل", "وفاق سطيف",
  "شباب بلوزداد", "شبيبة الساورة", "شباب الساورة", "شباب قسنطينة", "شباب باتنة",
  "أولمبيك أقبو", "أولمبيك المدية", "بارادو", "اتحاد بسكرة", "اتحاد خنشلة",
  "اتحاد الحراش", "شباب عين تموشنت", "شباب عين مليلة", "جمعية الشلف", "اتحاد عنابة",
];

export function isLigue1ClubName(name) {
  const s = String(name || "").trim();
  return Boolean(s) && LIGUE1_CLUB_NAMES.some((c) => s === c || s.startsWith(c + " ") || s === c.replace(/^أ/, "ا"));
}

/** قاموس أسماء أنديتنا بالإنجليزية كما تظهر في ESPN لترجمتها بشكل مضمون إلى عربية سليمة */
const ALGERIAN_ESPN_CLUB_AR = new Map(
  [
    ["MC Alger", "مولودية الجزائر"],
    ["Mouloudia Alger", "مولودية الجزائر"],
    ["MC Oran", "مولودية وهران"],
    ["USM Alger", "اتحاد الجزائر"],
    ["JS Kabylie", "شبيبة القبائل"],
    ["CR Belouizdad", "شباب بلوزداد"],
    ["ES Sétif", "وفاق سطيف"],
    ["JS Saoura", "شبيبة الساورة"],
    ["CS Constantine", "شباب قسنطينة"],
    ["JSM Béjaïa", "شبيبة بجاية"],
    ["Paradou AC", "بارادو"],
    ["Olympique Akbou", "أولمبيك أقبو"],
    ["ASO Chlef", "جمعية الشلف"],
    ["US Biskra", "اتحاد بسكرة"],
    ["USM Khenchela", "اتحاد خنشلة"],
    ["USM El Harrach", "اتحاد الحراش"],
    ["ES Ben Aknoun", "اتحاد بن عكنون"],
    ["Olympique Magrane", "أولمبيك المغير"],
    ["Algeria", "الجزائر"],
  ].map(([en, ar]) => [normLookupKey(en), ar])
);

/** الأندية الكبرى التي تحظى باهتمام جماهيري واسع لدى متابعي القناة — القمم بينها فقط تستحق استطلاعاً عالمياً */
const BIG_WORLD_CLUBS = new Set(
  [
    "Real Madrid", "Barcelona", "Atletico Madrid", "Atletico de Madrid",
    "Manchester City", "Manchester United", "Liverpool", "Arsenal", "Chelsea",
    "Tottenham Hotspur", "Newcastle United", "Brighton & Hove Albion",
    "Bayern Munich", "Borussia Dortmund", "Bayer Leverkusen",
    "Inter Milan", "AC Milan", "Juventus", "Napoli",
    "Paris Saint-Germain", "Olympique Marseille", "Marseille",
    "Al Hilal", "Al-Nassr", "Al Ittihad",
    "Galatasaray", "Fenerbahce", "Benfica", "Porto",
  ].map((name) => normLookupKey(name))
);

/** بطولات ESPN لاستطلاعات القمم العالمية (الـ10 المعتمدة في المشروع + دوري أبطال أفريقيا لمصلحة أنديتنا القارية) */
export const DEFAULT_POLL_LEAGUES = [
  ...LIVE_LEAGUES,
  { slug: "caf.champions", nameAr: "دوري أبطال أفريقيا", shortAr: "دوري أبطال أفريقيا", priority: 92 },
];

/** رسالة الترحيب المثبتة — HTML بسيط ونظيف، بلا روابط خارجية، وفيها زر المشاركة الداخلي فقط */
export const WELCOME_MESSAGE_TEXT = [
  "🔴 <b>مرحباً بك في Sport News — نبض الكرة الجزائرية والعالمية!</b>",
  "",
  "قناة جزائرية تجمع لك أهم أخبار كرة القدم على مدار الساعة:",
  "🇩🇿 أخبار الرابطة الأولى وأنديتنا: مولودية الجزائر، شبيبة القبائل، وفاق سطيف، اتحاد الجزائر، شباب بلوزداد وكل الأندية.",
  "⭐ أخبار المنتخب الوطني «الخضر» ونجومنا المحترفين (محرز، آيت نوري، عمورة، غويري وغيرهم).",
  "⚡ التشكيلات الرسمية قبل المباريات، الأهداف، النتائج وصافرة النهاية.",
  "📺 إشعارات البث الرسمي المباشر المجاني فقط (من القنوات الرسمية بلا قرصنة).",
  "🗳️ استطلاعات توقعات قمم الرابطة الجزائرية وأهم المباريات — نحب نسمع رأيك وتوقعاتك!",
  "",
  "👇 <b>عجبتك القناة؟ اضغط الزر بالأسفل لترسل دعوة الانضمام لأصدقائك ومجموعاتك الكروية في تيليجرام بنقرة واحدة:</b>",
].join("\n");

/** نص الدعوة الجاهز الذي يرافق الرابط في نافذة المشاركة — قصير حتى يبقى رابط الزر ≤ 256 حرفاً */
export const WELCOME_SHARE_TEXT = "أخبار الرابطة والخضر هنا!";

/**
 * رابط المشاركة الداخلي لتيليجرام (t.me/share/url) — يفتح اختيار الدردشات والمجموعات داخل تيليجرام وليس متصفحاً خارجياً.
 * حد تيليجرام لرابط زر inline_keyboard هو 256 حرفاً، لذا نحذف النص المرافق إن تجاوز الحد ونُبقي رابط القناة نظيفاً.
 */
export function buildChannelShareUrl(shareText = WELCOME_SHARE_TEXT) {
  const base = `https://t.me/share/url?url=${encodeURIComponent(CHANNEL_PUBLIC_URL)}`;
  if (!shareText) return base;
  const full = `${base}&text=${encodeURIComponent(shareText)}`;
  return full.length <= 256 ? full : base;
}

/* ───────────────────── أدوات الوقت بتوقيت الجزائر ───────────────────── */

export function getAlgiersHourSafe(ms) {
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

function formatAlgiersDateLabel(ms) {
  try {
    return new Intl.DateTimeFormat("ar-DZ", {
      timeZone: "Africa/Algiers",
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date(ms));
  } catch {
    return formatAlgiersTime(ms);
  }
}

const MONTH_ENTRIES = [
  ["جانفي", 1], ["يناير", 1],
  ["فيفري", 2], ["فبراير", 2],
  ["مارس", 3],
  ["أفريل", 4], ["إبريل", 4], ["أبريل", 4], ["ابريل", 4],
  ["ماي", 5], ["مايو", 5],
  ["جوان", 6], ["يونيو", 6],
  ["جويلية", 7], ["يوليو", 7],
  ["أوت", 8], ["أغسطس", 8], ["اغسطس", 8],
  ["سبتمبر", 9],
  ["أكتوبر", 10], ["اكتوبر", 10],
  ["نوفمبر", 11], ["نونبر", 11],
  ["ديسمبر", 12],
];

function normMonthToken(s) {
  return String(s || "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06EDـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .trim();
}

const MONTH_BY_NORM = new Map(MONTH_ENTRIES.map(([name, num]) => [normMonthToken(name), num]));

/** يقرأ تاريخاً عربياً مثل «الجمعة 25 ديسمبر 2026» ويعيد مكوناته الحقيقية */
export function parseArabicDateParts(text) {
  const m = String(text || "").match(/(\d{1,2})\s+([^\s|]+)\s+(\d{4})/);
  if (!m) return null;
  const month = MONTH_BY_NORM.get(normMonthToken(m[2]));
  if (!month) return null;
  const day = Number(m[1]);
  const year = Number(m[3]);
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  return { year, month, day };
}

/** تحويل التاريخ والساعة المحلية (بتوقيت الجزائر UTC+1 الثابت بلا توقيت صيفي) إلى طابع زمني دقيق */
export function algiersKickoffMs(dateParts, hhmm) {
  if (!dateParts) return NaN;
  const tm = String(hhmm || "").match(/(\d{1,2}):(\d{2})/);
  if (!tm) return NaN;
  const hh = Number(tm[1]);
  const mi = Number(tm[2]);
  if (hh > 23 || mi > 59) return NaN;
  const pad = (n) => String(n).padStart(2, "0");
  const iso = `${dateParts.year}-${pad(dateParts.month)}-${pad(dateParts.day)}T${pad(hh)}:${pad(mi)}:00+01:00`;
  return Date.parse(iso);
}

/**
 * تنظيف اسم الفريق العربي من علامات التنسيق (**) ومن وصف الديربي بين قوسين مع إبقاء الاسم المختصر المألوف للنادي.
 * مثال: «النادي الرياضي القسنطيني (شباب قسنطينة)» → «شباب قسنطينة»، و«مولودية الجزائر (الديربي العاصمي)» → «مولودية الجزائر».
 */
export function cleanLocalTeamLabel(raw) {
  const src = String(raw || "").replace(/\*\*/g, " ").trim();
  const parens = [...src.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim());
  let s = src.replace(/\s*\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const nick = parens.find((p) => /^(?:شبيبة|شباب|اتحاد|مولودية|وفاق|أولمبيك|جمعية)/.test(p));
  if (nick) s = nick;
  return s;
}

/* ───────────────────── قراءة مباريات الرابطة الموثّقة من مقالات الموقع ───────────────────── */

/**
 * يقرأ جداول بطاقات المباريات وجداول المواعيد في ملفات المقالات المحلية (content/articles/*.md).
 * لا يعتمد إلا على جداول صريحة تتضمن الفريقين وتاريخاً باليوم والشهر والسنة وساعة دقيقة HH:MM، ولا يستنتج أي ساعة من كلام حر.
 */
export function loadVerifiedLocalFixtures(articlesDir = DEFAULT_ARTICLES_DIR) {
  const dir = articlesDir || DEFAULT_ARTICLES_DIR;
  const out = new Map();
  let files = [];
  try {
    if (!fs.existsSync(dir)) return [];
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
  } catch {
    return [];
  }

  for (const fileName of files) {
    let text = "";
    try {
      text = fs.readFileSync(path.join(dir, fileName), "utf8");
    } catch {
      continue;
    }
    if (!/الرابطة|موبيليس|الرابطة الأولى/.test(text)) continue;
    const lines = text.split(/\r?\n/);
    const rowCells = (line) => {
      const t = String(line || "").trim();
      if (!t.startsWith("|")) return null;
      const inner = t.slice(1, t.endsWith("|") ? -1 : undefined);
      return inner.split("|").map((c) => c.trim());
    };

    // (أ) بطاقات المباراة الفردية من عمودين: المباراة + اليوم/التاريخ + الساعة/التوقيت
    for (let i = 0; i < lines.length; i++) {
      const cells = rowCells(lines[i]);
      if (!cells || cells.length !== 2 || cells[0] !== "المباراة") continue;
      const fields = {};
      for (let j = i; j < Math.min(lines.length, i + 12); j++) {
        const c = rowCells(lines[j]);
        if (!c || c.length !== 2) continue;
        fields[c[0]] = c[1];
      }
      const dCell = fields["التاريخ"] || fields["اليوم والتاريخ"] || "";
      const tCell = fields["التوقيت"] || Object.entries(fields).find(([k]) => k.startsWith("الساعة"))?.[1] || "";
      const mCell = cells[1];
      const leagueCell = fields["البطولة"] || fields["المنافسة"] || "";
      const isLeagueRelated = /الرابطة|موبيليس/.test(`${leagueCell} ${text.slice(0, 1800)}`);
      if (!isLeagueRelated) continue;

      const parts = mCell.includes("×") ? mCell.split("×") : mCell.split(/\s+ضد\s+/);
      if (parts.length !== 2) continue;
      const homeAr = cleanLocalTeamLabel(parts[0]);
      const awayAr = cleanLocalTeamLabel(parts[1]);
      if (!isLigue1ClubName(homeAr) || !isLigue1ClubName(awayAr) || homeAr === awayAr) continue;

      const dateParts = parseArabicDateParts(dCell);
      const kickoffMs = algiersKickoffMs(dateParts, tCell);
      if (!Number.isFinite(kickoffMs)) continue;

      const derby = /ديربي/.test(mCell) || (awayAr.includes("مولودية") && homeAr.includes("اتحاد الجزائر")) || (homeAr.includes("مولودية") && awayAr.includes("اتحاد الجزائر"));
      const key = `local:${kickoffMs}:${homeAr}-${awayAr}`;
      const leagueShortAr = leagueCell ? leagueCell.split("—")[0].replace(/[«»]/g, "").trim().slice(0, 60) : "الرابطة الأولى (موبيليس)";
      if (!out.has(key)) {
        out.set(key, {
          key,
          id: key,
          source: "local-articles",
          sourceFile: fileName,
          state: "pre",
          leagueSlug: "dz-ligue1",
          leagueNameAr: "الرابطة الجزائرية المحترفة الأولى (موبيليس)",
          leagueShortAr: leagueShortAr || "الرابطة الأولى (موبيليس)",
          kickoffMs,
          home: { raw: homeAr, ar: homeAr },
          away: { raw: awayAr, ar: awayAr },
          derby: Boolean(derby),
        });
      }
    }

    // (ب) جداول المواعيد المتعددة (اليوم والتاريخ | الساعة | المباراة | الجولة | الملعب)
    for (const line of lines) {
      const cols = rowCells(line);
      if (!cols || cols.length < 4) continue;
      const dateParts = parseArabicDateParts(cols[0]);
      const hhmm = cols[1];
      const matchCell = cols[2] || "";
      if (!dateParts || !/^\d{1,2}:\d{2}$/.test(hhmm)) continue;
      const parts = matchCell.includes("×") ? matchCell.split("×") : matchCell.split(/\s+ضد\s+/);
      if (parts.length !== 2) continue;
      const homeAr = cleanLocalTeamLabel(parts[0]);
      const awayAr = cleanLocalTeamLabel(parts[1]);
      if (!isLigue1ClubName(homeAr) || !isLigue1ClubName(awayAr) || homeAr === awayAr) continue;
      const kickoffMs = algiersKickoffMs(dateParts, hhmm);
      if (!Number.isFinite(kickoffMs)) continue;
      const derby = /ديربي/.test(matchCell);
      const key = `local:${kickoffMs}:${homeAr}-${awayAr}`;
      if (!out.has(key)) {
        out.set(key, {
          key,
          id: key,
          source: "local-articles",
          sourceFile: fileName,
          state: "pre",
          leagueSlug: "dz-ligue1",
          leagueNameAr: "الرابطة الجزائرية المحترفة الأولى (موبيليس)",
          leagueShortAr: "الرابطة الأولى (موبيليس)",
          kickoffMs,
          home: { raw: homeAr, ar: homeAr },
          away: { raw: awayAr, ar: awayAr },
          derby: Boolean(derby),
        });
      }
    }
  }

  return [...out.values()].sort((a, b) => a.kickoffMs - b.kickoffMs);
}

/* ───────────────────── توليد سؤال الاستطلاع وخياراته ───────────────────── */

/** يبني سؤالاً عربياً قصيراً جذاباً ونصوص خيارات ثلاثة (فوز المضيف / تعادل / فوز الضيف) */
export function composeMatchPoll(fixture) {
  const home = String(fixture.home.ar || fixture.home.raw || "").trim().slice(0, 90);
  const away = String(fixture.away.ar || fixture.away.raw || "").trim().slice(0, 90);
  const leagueLabel = String(fixture.leagueShortAr || fixture.leagueNameAr || "مباراة اليوم").trim().slice(0, 80);
  const dayLabel = formatAlgiersDateLabel(fixture.kickoffMs);
  const timeLabel = formatAlgiersTime(fixture.kickoffMs);

  const head = fixture.derby
    ? `🔥 ديربي الجزائر! من يحسم التوقع؟`
    : fixture.leagueSlug === "dz-ligue1" ? "⚽ قمة في الرابطة الأولى! من يفوز؟" : "🔥 قمة مرتقبة! من يفوز؟";

  const rawQuestion = `${head}\n${home} × ${away}\n🏆 ${leagueLabel}\n🕒 ${dayLabel}، الساعة ${timeLabel} بتوقيت الجزائر — صوّت قبل صافرة البداية!`;
  const question = rawQuestion.length <= 300 ? rawQuestion : rawQuestion.slice(0, 300);

  return {
    question,
    options: [{ text: home }, { text: "تعادل 🤝" }, { text: away }],
    leagueLabel,
    previewText: `${question}\nخيارات التصويت: ${home} | تعادل | ${away}`,
  };
}

/* ───────────────────── اختيار مرشح الاستطلاع الأفضل ───────────────────── */

function normalizeLocalCandidate(f) {
  if (!f || typeof f !== "object") return null;
  const homeAr = String(f.home?.ar || f.home || f.homeAr || "").trim();
  const awayAr = String(f.away?.ar || f.away || f.awayAr || "").trim();
  const kickoffMs = Number(f.kickoffMs);
  if (!homeAr || !awayAr || homeAr === awayAr || !Number.isFinite(kickoffMs)) return null;
  return {
    key: f.key || `local:${kickoffMs}:${homeAr}-${awayAr}`,
    source: f.source || "local-articles",
    state: "pre",
    leagueSlug: f.leagueSlug || "dz-ligue1",
    leagueNameAr: f.leagueNameAr || "الرابطة الجزائرية المحترفة الأولى (موبيليس)",
    leagueShortAr: f.leagueShortAr || "الرابطة الأولى (موبيليس)",
    kickoffMs,
    home: { raw: f.home?.raw || homeAr, ar: homeAr },
    away: { raw: f.away?.raw || awayAr, ar: awayAr },
    derby: Boolean(f.derby),
    priority: 1000,
  };
}

function cleanEspnArabicTeam(teamObj) {
  const raw = String(teamObj?.raw || "").trim();
  const key = normLookupKey(raw);
  if (key && ALGERIAN_ESPN_CLUB_AR.has(key)) {
    const ar = ALGERIAN_ESPN_CLUB_AR.get(key);
    return { ar, isLocal: true };
  }
  const fromNorm = String(teamObj?.ar || "").trim();
  const candidate = fromNorm && fromNorm !== "الفريق" ? fromNorm : teamArName(raw);
  const ar = candidate && candidate !== "الفريق" ? candidate : "";
  // رفض أي اسم ترجمته غامضة أو فيه أحرف لاتينية كي لا يظهر اسم مشوّه في استطلاع
  if (!ar || /[A-Za-z]/.test(ar) || !/[\u0621-\u064A]/.test(ar)) return { ar: "", isLocal: false };
  return { ar, isLocal: false };
}

function isBigClubInPoll(m, teamObj) {
  const key = normLookupKey(teamObj?.raw || "");
  if (!key) return false;
  if (BIG_WORLD_CLUBS.has(key)) return true;
  // الأهلي السعودي (نادي محرز) في الدوري السعودي
  if (m.slug === "ksa.1" && (key === normLookupKey("Al-Ahli") || key === normLookupKey("Al Ahli"))) return true;
  return false;
}

/** يعيد درجة أهمية مباراة ESPN للاستطلاع (0 = لا تصلح لاستطلاع جماهيري كبير) */
export function scoreEspnPollMatch(m) {
  if (!m || m.state !== "pre") return { score: 0, homeAr: "", awayAr: "" };
  const home = cleanEspnArabicTeam(m.home);
  const away = cleanEspnArabicTeam(m.away);
  if (!home.ar || !away.ar || home.ar === away.ar) return { score: 0, homeAr: "", awayAr: "" };

  // مباريات المنتخب الجزائري وأنديتنا الجزائرية دائماً لها أولوية خاصة
  const homeKey = normLookupKey(m.home?.raw || "");
  const awayKey = normLookupKey(m.away?.raw || "");
  const involvesAlgeria = home.isLocal || away.isLocal || homeKey === "algeria" || awayKey === "algeria";
  if (involvesAlgeria) {
    return { score: 900, homeAr: home.ar, awayAr: away.ar };
  }

  const hb = isBigClubInPoll(m, m.home);
  const ab = isBigClubInPoll(m, m.away);
  const slug = m.slug || "";
  if (hb && ab) return { score: 300, homeAr: home.ar, awayAr: away.ar };
  if ((hb || ab) && slug === "uefa.champions") return { score: 240, homeAr: home.ar, awayAr: away.ar };
  if ((hb || ab) && ["eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "ksa.1"].includes(slug)) {
    return { score: 200, homeAr: home.ar, awayAr: away.ar };
  }
  return { score: 0, homeAr: home.ar, awayAr: away.ar };
}

function normalizeEspnCandidate(m, scored) {
  const leagueInfo = DEFAULT_POLL_LEAGUES.find((l) => l.slug === m.slug);
  return {
    key: `espn:${m.id}`,
    id: m.id,
    source: "espn",
    state: m.state,
    leagueSlug: m.slug || "",
    leagueNameAr: m.leagueNameAr || leagueInfo?.nameAr || "بطولة كرة القدم",
    leagueShortAr: m.leagueShortAr || leagueInfo?.shortAr || "كرة القدم",
    kickoffMs: Number(m.kickoffMs),
    home: { raw: m.home?.raw || "", ar: scored.homeAr },
    away: { raw: m.away?.raw || "", ar: scored.awayAr },
    derby: false,
    priority: scored.score,
  };
}

/**
 * ينفّذ دورة خدمة النمو (الرسالة الترحيبية المثبتة ثم استطلاع التوقعات إن حان وقته).
 * ctx = { state, nowMs, chatId, dryRun, persist }
 * options (تُمرّر عبر growthOptions في runAutopost أو مباشرة):
 *   skipWelcome, skipPolls, apiFn, localFixtures, articlesDir, espnMatches, pollLeagues,
 *   espnFixtures, fetchEspnJson, pollCooldownMs, minLeadMs, maxLocalLeadMs, maxEspnLeadMs,
 *   ignoreQuietHours, shareText
 */
export async function runGrowthCoverage(ctx = {}, options = {}) {
  const state = ctx.state || {};
  const nowMs = Number(ctx.nowMs || Date.now());
  const chatId = (String(ctx.chatId || "").trim()) || process.env.TELEGRAM_CHAT_ID || DEFAULT_CHAT_ID;
  const dryRun = Boolean(ctx.dryRun);
  const persist = typeof ctx.persist === "function" ? ctx.persist : () => {};

  const out = {
    ok: true,
    items: [],
    count: 0,
    welcomeCount: 0,
    pollCount: 0,
    welcomePreview: null,
    pollPreview: null,
  };

  const callApi = typeof options.apiFn === "function"
    ? options.apiFn
    : (method, payload, opts) => telegramApi(method, payload, opts);

  // 1) الرسالة الترحيبية المثبتة — مرة واحدة فقط في تاريخ القناة
  if (options.skipWelcome !== true && !state.growthWelcomeSentAt) {
    const shareUrl = buildChannelShareUrl(options.shareText !== undefined ? options.shareText : undefined);
    const payload = {
      chat_id: chatId,
      text: WELCOME_MESSAGE_TEXT,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: {
        inline_keyboard: [[{ text: "📲 شارك القناة مع أصدقائك", url: shareUrl }]],
      },
    };

    if (dryRun) {
      out.welcomePreview = { text: WELCOME_MESSAGE_TEXT, shareUrl };
      out.welcomeCount = 1;
      out.items.push({ type: "growth-welcome", title: "رسالة ترحيبية مع زر مشاركة (معاينة)", previewText: WELCOME_MESSAGE_TEXT, messageId: null });
    } else {
      let res;
      try {
        res = await callApi("sendMessage", payload);
      } catch (err) {
        res = { ok: false, description: String(err?.message || err) };
      }
      if (res && res.ok && Number(res.data?.message_id || res.data?.messageId || 0) > 0) {
        const msgId = Number(res.data?.message_id || res.data?.messageId);
        if (!state.growthWelcomeSentAt) {
          state.growthWelcomeSentAt = nowMs;
        }
        // محاولة تثبيت هادئة: فشل الصلاحية لا يمنع حفظ الإرسال ولا يعيد الترحيب مستقبلاً
        let pinned = false;
        try {
          const pinRes = await callApi("pinChatMessage", {
            chat_id: chatId,
            message_id: msgId,
            disable_notification: true,
          });
          pinned = Boolean(pinRes && pinRes.ok);
        } catch {
          pinned = false;
        }
        out.welcomeCount = 1;
        out.items.push({
          type: "growth-welcome",
          title: "رسالة ترحيبية بزر مشاركة القناة",
          previewText: WELCOME_MESSAGE_TEXT,
          messageId: msgId,
          pinned,
        });
        try { persist(); } catch { /* حفظ الملف لا يوقف الجولة */ }
      } else if (res && res.description && /chat not found|bot is not a member|Forbidden|bot was blocked|401|Unauthorized/i.test(String(res.description))) {
        out.ok = true;
        out.blockedReason = res.description;
        return out;
      } else {
        console.log(`تنبيه خدمة النمو: تعذّر إرسال رسالة الترحيب الآن (${String(res?.description || "سبب غير معروف").slice(0, 120)}) — سنحاول لاحقاً.`);
      }
    }
  }

  // 2) استطلاعات التوقعات — 1 كحد أقصى بالجولة، فاصل 20 ساعة، في ساعات النشاط بالجزائر، ولا تكرار لنفس المباراة
  if (options.skipPolls !== true) {
    const pollCooldownMs = Number.isFinite(Number(options.pollCooldownMs))
      ? Math.max(0, Number(options.pollCooldownMs))
      : DEFAULT_POLL_COOLDOWN_MS;
    const minLeadMs = Number.isFinite(Number(options.minLeadMs)) ? Math.max(0, Number(options.minLeadMs)) : DEFAULT_MIN_LEAD_MS;
    const maxLocalLeadMs = Number.isFinite(Number(options.maxLocalLeadMs)) ? Number(options.maxLocalLeadMs) : DEFAULT_MAX_LOCAL_LEAD_MS;
    const maxEspnLeadMs = Number.isFinite(Number(options.maxEspnLeadMs)) ? Number(options.maxEspnLeadMs) : DEFAULT_MAX_ESPN_LEAD_MS;

    const sentPolls = state.growthPolls && typeof state.growthPolls === "object" ? state.growthPolls : {};
    const lastPollAt = Math.max(
      0,
      ...Object.values(sentPolls).map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0)
    );

    const algiersHour = getAlgiersHourSafe(nowMs);
    const inActiveHours = options.ignoreQuietHours === true || (algiersHour >= 9 && algiersHour < 23);
    const cooldownReady = options.ignoreCooldown === true || nowMs - lastPollAt >= pollCooldownMs;

    let chosen = null;
    let previewItem = null;

    if (inActiveHours && cooldownReady) {
      // أ) الأولوية لقمم الرابطة الجزائرية المحلية الموثّقة (الأقرب انطلاقاً أولاً!)
      const localRaw = Array.isArray(options.localFixtures)
        ? options.localFixtures
        : loadVerifiedLocalFixtures(options.articlesDir || DEFAULT_ARTICLES_DIR);

      const localCandidates = localRaw
        .map(normalizeLocalCandidate)
        .filter(Boolean)
        .filter((f) => !sentPolls[f.key])
        .filter((f) => f.kickoffMs - nowMs >= minLeadMs && f.kickoffMs - nowMs <= maxLocalLeadMs)
        .sort((a, b) => (b.priority - a.priority) || (a.kickoffMs - b.kickoffMs));

      chosen = localCandidates[0] || null;

      // ب) إن لم توجد قمة محلية قادمة في النافذة نختار قمة عالمية كبيرة من جدول ESPN الحقيقي
      if (!chosen) {
        try {
          let espnMatches = Array.isArray(options.espnMatches) ? options.espnMatches : null;
          if (!espnMatches) {
            espnMatches = await fetchScoreboardsForNow(nowMs, {
              espnFixtures: options.espnFixtures,
              fetchEspnJson: options.fetchEspnJson,
              leagues: Array.isArray(options.pollLeagues) && options.pollLeagues.length ? options.pollLeagues : DEFAULT_POLL_LEAGUES,
            });
          }
          const seenEspn = new Set();
          const worldCandidates = [];
          for (const m of espnMatches || []) {
            if (!m || m.state !== "pre" || !Number.isFinite(Number(m.kickoffMs))) continue;
            const kickoffMs = Number(m.kickoffMs);
            if (kickoffMs - nowMs < minLeadMs || kickoffMs - nowMs > maxEspnLeadMs) continue;
            const cand = normalizeEspnCandidate({ ...m, kickoffMs }, scoreEspnPollMatch({ ...m, kickoffMs }));
            if (cand.priority <= 0 || sentPolls[cand.key] || seenEspn.has(cand.key)) continue;
            seenEspn.add(cand.key);
            worldCandidates.push(cand);
          }
          worldCandidates.sort((a, b) => (b.priority - a.priority) || (a.kickoffMs - b.kickoffMs));
          chosen = worldCandidates[0] || null;
        } catch (err) {
          console.log(`تنبيه استطلاعات التوقعات (لا يوقف البوت): تعذّر قراءة جدول ESPN (${String(err?.message || err).slice(0, 100)}).`);
        }
      }
    }

    if (chosen) {
      const poll = composeMatchPoll(chosen);
      const closeDateSec = Math.floor(Number(chosen.kickoffMs) / 1000);
      const payload = {
        chat_id: chatId,
        question: poll.question,
        options: poll.options,
        type: "regular",
        is_anonymous: true,
        allows_multiple_answers: false,
      };
      // close_date مطلوب أن يكون بعد 5 ثوانٍ وقبل 31 يوماً — نافذتنا بين 60 دقيقة و5 أيام فهو دائماً صالح
      if (Number.isFinite(closeDateSec) && closeDateSec > Math.floor(nowMs / 1000) + 60) {
        payload.close_date = closeDateSec;
      }

      if (dryRun) {
        out.pollPreview = { ...payload, fixtureKey: chosen.key, fixtureTitle: `${chosen.home.ar} × ${chosen.away.ar}` };
        out.pollCount = 1;
        previewItem = {
          type: "growth-poll",
          title: `معاينة استطلاع: ${chosen.home.ar} × ${chosen.away.ar}`,
          previewText: poll.previewText,
          messageId: null,
          fixtureKey: chosen.key,
        };
      } else {
        let pollRes;
        try {
          pollRes = await callApi("sendPoll", payload);
        } catch (err) {
          pollRes = { ok: false, description: String(err?.message || err) };
        }
        if (pollRes && pollRes.ok) {
          if (!state.growthPolls || typeof state.growthPolls !== "object") state.growthPolls = {};
          state.growthPolls[chosen.key] = nowMs;
          state.lastRunAt = new Date(nowMs).toISOString();
          out.pollCount = 1;
          previewItem = {
            type: "growth-poll",
            title: `استطلاع توقعات: ${chosen.home.ar} × ${chosen.away.ar}`,
            previewText: poll.previewText,
            messageId: Number(pollRes.data?.message_id || 0) || null,
            fixtureKey: chosen.key,
          };
          try { persist(); } catch { /* تجاهل خطأ حفظ الملف */ }
        } else {
          console.log(`تنبيه استطلاعات التوقعات: تيليجرام رفض sendPoll (${String(pollRes?.description || "سبب غير معروف").slice(0, 120)}) — لم يُحفظ المفتاح وسنحاول لاحقاً.`);
        }
      }

      if (previewItem) out.items.push(previewItem);
    }
  }

  out.count = out.items.length;
  return out;
}
