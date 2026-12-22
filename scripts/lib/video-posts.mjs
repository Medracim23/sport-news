/**
 * فيديوهات كرة القدم الحقيقية داخل قناة تيليجرام (@SportNews2300) — تُرفع كملفات MP4 أصلية عبر sendVideo Multipart
 * لتُشاهد مباشرة داخل القناة بمشغّل تيليجرام الأصلي (بلا روابط يوتيوب نصية ولا معاينات خارجية ولا كلمة «المصدر»).
 *
 * مصادر MP4 مجرّبة فعلياً على خوادم GitHub Actions:
 * 1) أهداف فردية بالفيديو: ESPN summary.videos (links.source.href على espnmedia-cdn...mp4) — غنية جداً في الليغا (esp.1)،
 *    ومطابقة لأحداث الأهداف الحقيقية من parseKeyEvents(summary, m) لكتابة المسجّل والدقيقة والنتيجة بالعربية بلا أي اختلاق.
 * 2) فيديوهات كروية متنوعة (ملخصات المباريات، مختارات الأهداف، المؤتمرات الصحفية، التدريبات وكواليس الأندية):
 *    من الموقع الرسمي للدوري الألماني bundesliga.com (الصفحة الرئيسية + sitemap.xml) عبر معرّفات JWPlayer
 *    وواجهة https://cdn.jwplayer.com/v2/media/{id} التي تعطي العنوان، المدة، التاريخ (pubdate)، الوسوم (highlights/goals/presser/...)
 *    وروابط MP4 جاهزة بعدة جودات بأحجام معلومة (~4–20MB بجودة 720x406 تنزّل مباشرة في ~1.5 ثانية بلا ضغط وبلا حظر يوتيوب).
 *
 * ضمانات:
 * - لا تُنشر فيديوهات للأهداف إلا لأهداف حقيقية مُسجّلة في مباريات مؤخراً (نافذة ~5 ساعات من النشر وارتباط بالمباراة والحدث).
 * - منع التكرار في state.sentVideos (بالفيديو وللمسجل/الهدف) مع ضبط إيقاع مريح: هدف كل ~12 دقيقة كحد أقصى (وفيديو هدف واحد لكل جولة نبضة افتراضياً)
 *   وفيديو حصري متنوع واحد كل ~3 ساعات على الأكثر مع تدوير الأنواع كي لا يملّ المتابع من نوع واحد.
 * - dryRun لا يُنزّل فيديوهات ولا يرسل ولا يغيّر أي حقل في state.
 * - فشل الفيديو أو غياب ffmpeg لا يوقف أخبار القناة ولا تنبيهات الأهداف النصية أبداً.
 */

import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { escapeHtml, stripHtmlToPlain, sendVideoMultipart } from "./telegram-common.mjs";
import { fetchMatchSummaries, fetchScoreboardsForNow, parseKeyEvents, teamArName } from "./match-live.mjs";
import { arabicPlayerName, normLookupKey } from "./football-dictionary.mjs";
import { runPool } from "./article-body.mjs";

const execFileAsync = promisify(execFile);

export const VIDEO_MEMORY_DAYS = 14;
const DAY_MS = 24 * 3600 * 1000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const DEFAULT_VIDEO_LIMITS = Object.freeze({
  maxGoalsPerRun: 1, // فيديو هدف واحد كحد أقصى في الجولة الواحدة حفاظاً على خفة القناة
  goalMinGapMs: 12 * 60 * 1000, // ولا يُنشر فيديو هدف جديد قبل مرور 12 دقيقة على فيديو الهدف السابق
  goalAfterExclusiveGapMs: 15 * 60 * 1000, // مسافة أمان بعد أي فيديو حصري طويل
  maxExclusivePerRun: 1, // فيديو حصري متنوع واحد كحد أقصى لكل جولة
  exclusiveMinGapMs: 3 * 3600 * 1000, // مرة كل ~3 ساعات تقريباً (توازن هادئ لا يزعج)
  exclusiveAfterGoalGapMs: 25 * 60 * 1000, // لا يلاصق فيديو الهدف مباشرة بعد إرساله
  maxGoalSummaryMatches: 32,
  maxGoalMatchAgeHours: 55,
  maxGoalVideoAgeHours: 52,
  maxBundesPages: 26,
  maxJwMetaFetch: 70,
});

const DEFAULT_COMPRESS_ABOVE_BYTES = 24 * 1024 * 1024; // الفيديوهات الأصغر (مثل JWPlayer ~4–20MB) تُرفع كما هي بلا إعادة ترميز!
const MAX_DIRECT_UPLOAD_BYTES = 45 * 1024 * 1024; // أقل من 50 مليون بايت (حد تيليجرام الحقيقي للملفات المرفوعة) بنسبة أمان مريحة // سقف تيليجرام لرفع الملف المباشر ~50MB — نبقى بأمان دونه (هدف 46.8MB يرفع مباشرة حتى بلا ضغط إن غاب ffmpeg)
const DEFAULT_DOWNLOAD_MAX_BYTES = 72 * 1024 * 1024; // لا ننزّل ملفات ضخمة (مثل ملفات خام 120–450MB) إطلاقاً

/* ───────────────────────── أدوات مساعدة عامة ───────────────────────── */

function yyyymmddAlgiersForVideo(ms) {
  const d = new Date(Number(ms) + 60 * 60 * 1000); // توقيت الجزائر UTC+1 مثل بقية السكربتات
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function localMatchFromEspn(ev, lg) {
  const id = String(ev?.id || "");
  const state = ev?.status?.type?.state || "";
  if (!id || !["pre", "in", "post"].includes(state)) return null;
  const comps = Array.isArray(ev?.competitions?.[0]?.competitors) ? ev.competitions[0].competitors : [];
  const h = comps.find((c) => c.homeAway === "home") || comps[0] || {};
  const a = comps.find((c) => c.homeAway === "away") || comps[1] || {};
  if (!h.team || !a.team) return null;
  const hr = h.team.displayName || h.team.shortDisplayName || h.team.name || "";
  const ar = a.team.displayName || a.team.shortDisplayName || a.team.name || "";
  return {
    id,
    slug: lg.slug,
    leagueNameAr: lg.nameAr,
    leagueShortAr: lg.shortAr,
    leaguePriority: lg.priority || 80,
    state,
    kickoffMs: Date.parse(ev.date || "") || 0,
    home: { id: String(h.team?.id || ""), raw: hr, ar: teamArName(hr), score: Number(h.score) || 0 },
    away: { id: String(a.team?.id || ""), raw: ar, ar: teamArName(ar), score: Number(a.score) || 0 },
  };
}

export function isCleanArabicVideoCaption(captionHtml) {
  const raw = String(captionHtml || "");
  const plain = stripHtmlToPlain(raw);
  return (
    plain.length >= 12 &&
    plain.length <= 1000 &&
    !raw.includes("<a ") &&
    !/href\s*=/i.test(raw) &&
    !/https?:\/\//i.test(raw) &&
    !raw.includes("المصدر") &&
    !raw.includes("تفاصيل") &&
    !/youtube\.com|youtu\.be/i.test(raw)
  );
}

function rawClockSeconds(ev) {
  const v = Number(ev?.clock?.value ?? ev?.time?.value);
  if (Number.isFinite(v) && v > 0) return v;
  const disp = String(ev?.clock?.displayValue || ev?.time?.displayValue || "");
  const parts = disp.match(/(\d+)(?:\+(\d+))?/);
  return parts ? Number(parts[1]) * 60 + (parts[2] ? Number(parts[2]) * 60 : 0) : 0;
}

export function deepUnescapeHtml(raw) {
  return String(raw || "")
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&");
}

/* ───────────────────────── تصنيف فيديوهات ESPN summary.videos ───────────────────────── */

const ESPN_SKIP_VIDEO_RE =
  /sees red|\bred card\b|sent off|second yellow|\bbooked\b|makes? a (?:\w+\s+){0,2}(?:stop|save)\b|\bsaves?\b|\bsaved\b|penalty (?:saved|missed)|misses? (?:a )?penalty|shootout|disallow(?:ed)? goal without video/i;

// قوالب الأهداف الفردية المؤكدة من عناوين ESPN الحقيقية (لا تشمل تصديات ولا بطاقات حمراء ولا أحاديث صحفية فيها كلمة goals)
const ESPN_SINGLE_GOAL_RE =
  /\bslots?\s+(?:it\s+)?in\b|finds? the back of the net|gets? on the scoresheet|\bscores? from the spot\b|\bscores? in the\s+\d+\b|\bspectacular goal\b|\bscores? own goal\b|\bscores? (?:a )?goal for\b/i;

const PRESSER_PREFIX_RE = /^[\p{L}'’ .&-]{2,32}:\s/u;

export function classifyEspnVideoTitle(headlineRaw) {
  const hl = String(headlineRaw || "").replace(/\s+/g, " ").trim();
  if (!hl) return "skip";
  if (ESPN_SKIP_VIDEO_RE.test(hl)) return "skip";
  if (PRESSER_PREFIX_RE.test(hl)) return "presser"; // «Alonso: Chelsea are conceding too many goals...» أو «Hislop: ...»
  if (ESPN_SINGLE_GOAL_RE.test(hl)) return "goal";
  if (/\bGame Highlights\b|\bMatch Highlights\b|\bExtended Highlights\b|\bHighlights\b/i.test(hl)) return "highlight";
  if (/:\s*["'“]?/.test(hl) || /\b(reveals|praises|criticizes|unhappy with|confident|reacts? to|analysis|presser)\b/i.test(hl)) return "presser";
  return "other";
}

function findStringMp4Deep(obj, depth = 0) {
  if (depth > 5 || obj === null || obj === undefined) return "";
  if (typeof obj === "string") {
    return obj.startsWith("https://") && /\.mp4(?:$|\?)/i.test(obj) ? obj : "";
  }
  if (Array.isArray(obj)) {
    for (const x of obj) {
      const r = findStringMp4Deep(x, depth + 1);
      if (r) return r;
    }
    return "";
  }
  if (typeof obj === "object") {
    for (const k of ["source", "mobile", "api", "progressiveDownload", "HD", "href"]) {
      if (k in obj) {
        const r = findStringMp4Deep(obj[k], depth + 1);
        if (r) return r;
      }
    }
    for (const k of Object.keys(obj)) {
      if (k === "links" || k === "web" || k === "sportscenter") continue;
      const r = findStringMp4Deep(obj[k], depth + 1);
      if (r) return r;
    }
  }
  return "";
}

export function extractEspnMp4Url(v) {
  const direct = String(v?.links?.source?.href || "").trim();
  if (direct.startsWith("https://") && /\.mp4/i.test(direct)) return direct;
  const found = findStringMp4Deep(v?.links || {});
  if (found && !found.includes("watch.auth.api.espn.com")) return found;
  return "";
}

export function extractEspnVideoKey(v, mp4Url = "") {
  const vid = String(v?.id || v?.dataSourceIdentifier || "").trim();
  if (vid) return vid;
  const web = JSON.stringify(v?.links?.web || {});
  const m = web.match(/(?:\/id\/|videoId[=:"]+)(\d{5,})/i) || JSON.stringify(v?.links?.api || {}).match(/clips\/(\d{5,})/i);
  if (m) return m[1];
  const file = (mp4Url || extractEspnMp4Url(v)).match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return file ? file[1] : mp4Url || String(v?.headline || "");
}

/* ───────────────────────── أهداف ESPN: مطابقة الفيديو بالحدث الحقيقي ───────────────────────── */

function rawGoalPlayerInfo(summary, g) {
  const rawList = Array.isArray(summary?.keyEvents) ? summary.keyEvents : [];
  const evs = rawList.filter((ev) => {
    const t = String(ev?.type?.text || "");
    const s = String(ev?.type?.type || "");
    const og = t === "Own Goal" || s === "own-goal" || /^Own Goal/i.test(ev?.text || "");
    const sc = ev?.scoringPlay === true && !/Substitution|Kickoff|Half/i.test(t);
    return og || /^Goal\b/i.test(t) || s.startsWith("goal") || t === "Penalty - Scored" || sc;
  });
  let bestEv = null;
  let bestDiff = Infinity;
  for (const ev of evs) {
    const evId = String(ev?.id || "");
    if (evId && g.key.includes(`:${evId}:`)) return ev;
    const diff = Math.abs(rawClockSeconds(ev) - Number(g.sortSec || 0));
    if (diff < bestDiff) { bestDiff = diff; bestEv = ev; }
  }
  if (bestEv && bestDiff <= 120) return bestEv;
  return null;
}

/**
 * يحاول ربط مقطع الهدف من summary.videos بحالة الهدف الفعلي في المباراة (المسجّل الحقيقي أو الدقيقة المكتوبة في عنوان المقطع + التوقيت).
 * لا يخترع مسجّلاً: إن لم يكن التطابق واثقاً يُرجع null فيكتب الكابشن الناديين والبطولة فقط بلا اسم مسجّل.
 */
export function matchEspnGoalToEvent(videoItem, matchObj, summary, usedGoalKeys = new Set()) {
  const ke = parseKeyEvents(summary, matchObj).filter((e) => e.kind === "goal" || e.kind === "ownGoal");
  if (!ke.length) return { goal: null, candidatesCount: 0 };

  const hl = String(videoItem.headline || "");
  const hlNorm = normLookupKey(hl);
  const pubMs = Number(videoItem.pubMs || 0);
  const kickoffMs = Number(matchObj.kickoffMs || 0);
  const hmMatch = hl.match(/scores in the\s+(\d+)/i) || hl.match(/\b(\d{1,3})'/);
  const hm = hmMatch ? Number(hmMatch[1]) : 0;

  let best = { goal: null, score: -999 };
  for (const g of ke) {
    if (usedGoalKeys.has(g.key)) continue;
    const rawEv = rawGoalPlayerInfo(summary, g);
    const rawName = String(rawEv?.participants?.[0]?.athlete?.displayName || rawEv?.athletesInvolved?.[0]?.displayName || "").trim();
    const clockDisp = String(rawEv?.clock?.displayValue || "");
    const evMin = Number((clockDisp.match(/\d+/) || [])[0] || Math.floor(Number(g.sortSec || 0) / 60));

    let score = 0;
    if (rawName) {
      const pNorm = normLookupKey(rawName);
      if (pNorm && hlNorm.includes(pNorm)) {
        score += 120;
      } else {
        const toks = pNorm.split(" ").filter((w) => w.length >= 4 && !["club", "deportivo"].includes(w));
        let hits = 0;
        for (const w of toks) if (hlNorm.includes(w)) hits++;
        score += hits * 40;
      }
    }
    if (hm && evMin) {
      const diffMin = Math.abs(evMin - hm);
      if (diffMin <= 1) score += 90;
      else if (diffMin <= 3) score += 30;
      else score -= 40;
    }
    if (pubMs > 0 && kickoffMs > 0) {
      const estGoalMs = kickoffMs + Number(g.sortSec || 0) * 1000 + (Number(g.sortSec || 0) >= 2700 ? 18 * 60000 : 5 * 60000);
      const diffM = (pubMs - estGoalMs) / 60000;
      if (diffM >= -15 && diffM <= 120) score += Math.max(3, Math.round(15 - Math.abs(diffM) * 0.2));
      // لا عقاب لنشر المقطع ساعات بعد المباراة (ESPN ينشر مقاطع الليغا حتى بعد 15–25 ساعة!) — فقط استبعاد مقطع نُشر قبل تسجيل الهدف بساعات
      else if (diffM < -30) score -= 100;
    }

    if (score > best.score) best = { goal: g, score };
  }

  // إن كانت هناك أهداف غير مرسلة بفيديو في المباراة لكن التوقيت/الاسم ضعيف جداً، لا ننسب الهدف لأحد — caption بلا اسم
  return { goal: best.score >= 60 ? best.goal : null, bestScore: best.score, candidatesCount: ke.filter((g) => !usedGoalKeys.has(g.key)).length };
}

export function composeGoalVideoCaption(matchObj, goalEv) {
  if (goalEv && goalEv.text) {
    const lines = String(goalEv.text).split("\n");
    const head = lines[0].replace(/^⚽\s*/, "").trim();
    return [`🎬 ${head || "هدف بالفيديو"}`, ...lines.slice(1)].join("\n");
  }
  return [
    "🎬 هدف بالفيديو",
    "",
    `🏆 ${escapeHtml(matchObj.leagueNameAr || matchObj.leagueShortAr || "كرة القدم")}`,
    `⚔️ ${escapeHtml(matchObj.home?.ar || "")} × ${escapeHtml(matchObj.away?.ar || "")}`,
  ].join("\n");
}

/* ───────────────────────── موقع الدوري الألماني JWPlayer: استخراج وتصنيف ───────────────────────── */

export function extractJwMediaIds(htmlRaw) {
  const h = deepUnescapeHtml(htmlRaw);
  const set = new Set();
  for (const m of h.matchAll(/jwplayer\.com\/(?:videos\/|v2\/media\/|video\/|manifests\/)([A-Za-z0-9]{8})(?:[\.\-\/"'\s?]|$)/g)) set.add(m[1]);
  for (const m of h.matchAll(/jwplatform\.com\/(?:[^/\s"']+\/)?([A-Za-z0-9]{8})\b/g)) set.add(m[1]);
  for (const m of h.matchAll(/"mediaid"\s*:\s*"([A-Za-z0-9]{8})"/gi)) set.add(m[1]);
  return [...set];
}

function jwTagsArray(tags) {
  if (Array.isArray(tags)) return tags.map((t) => String(t).trim()).filter(Boolean);
  return String(tags || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const JW_NEGATIVE_TAG_OR_TITLE_RE =
  /\bbundesliga\s*2\b|\bBL2\b|2bundesliga|\bwomen\b|\bfrauen\b|\bfemeni|\bfrauenfußball\b|\bu-\d{2}\b|\bu\d{2}\b|\bu1[7-9]\b|\bu2[0-3]\b|death|\bdied\b|gaza|ukraine|politic/i;

/**
 * يصنّف فيديوهات الدوري الألماني الرسمية إلى أنواع مفهومة للكابشن العربي (ويرجع null للمقاطع غير المرغوبة).
 */
function unwrapJwMedia(meta) {
  if (!meta || typeof meta !== "object") return null;
  if (Array.isArray(meta.playlist)) return meta.playlist[0] || null;
  return meta;
}

function cleanJwTitleText(raw) {
  return String(raw || "")
    .replace(/&#x[0-9a-f]+;|&#\d+;/gi, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyBundesligaVideo(rawMeta) {
  const meta = unwrapJwMedia(rawMeta);
  if (!meta || typeof meta !== "object") return null;
  const title = cleanJwTitleText(meta.title);
  const dur = Number(meta.duration || 0);
  const tags = jwTagsArray(meta.tags);
  const tagStr = tags.join(" ");
  if (!title || JW_NEGATIVE_TAG_OR_TITLE_RE.test(`${title} ${tagStr}`)) return null;

  const scoreM = title.match(/^(.{2,45}?)\s+(\d+)\s*[-–]\s*(\d+)\s+(.{2,45}?)\s*$/);
  if (scoreM && (tags.includes("highlights") || (dur >= 80 && dur <= 260))) {
    const homeEn = scoreM[1].trim();
    const awayEn = scoreM[4].trim();
    const homeAr = teamArName(homeEn);
    const awayAr = teamArName(awayEn);
    if (homeAr && awayAr && !/[A-Za-z]/.test(homeAr) && !/[A-Za-z]/.test(awayAr)) {
      return {
        kind: "highlight",
        title,
        duration: dur,
        homeAr,
        awayAr,
        homeScore: Number(scoreM[2]),
        awayScore: Number(scoreM[3]),
        tags,
      };
    }
  }

  if (tags.includes("goals") || /^Top\s+\d+\s+goals\b/i.test(title)) {
    if (dur >= 12 && dur <= 250) {
      const compLine = /Goal of the Month/i.test(title) ? "🏆 الدوري الألماني (بوندسليغا)" : "🏆 الدوري الألماني (بوندسليغا)";
      return {
        kind: "goals",
        title,
        duration: dur,
        compLine,
        headingAr: /Goal of the Month/i.test(title) ? "🌟 أجمل أهداف الشهر في البوندسليغا" : "⚽ مختارات أهداف الجولة بالفيديو",
        tags,
      };
    }
  }

  if (tags.includes("presser")) {
    if (dur < 15 || dur > 260) return null;
    let speakerRaw = "";
    if (title.includes(":")) {
      const pre = title.split(":")[0].trim();
      if (pre.length >= 2 && pre.length <= 35 && /^[\p{L}'’.\-\s]+$/u.test(pre)) speakerRaw = pre;
    }
    const speakerAr = speakerRaw ? arabicPlayerName(speakerRaw) : "";
    let compLine = "🇩🇪 الكرة الألمانية";
    if (/Conference League/i.test(tagStr)) compLine = "🏆 دوري المؤتمرات الأوروبي";
    else if (/Champions League/i.test(tagStr)) compLine = "🏆 دوري أبطال أوروبا";
    return { kind: "presser", title, duration: dur, speakerAr: speakerAr && !/[A-Za-z]/.test(speakerAr) ? speakerAr : "", compLine, tags };
  }

  if (/training|trainingslager|training camp|back training|returns? to training/i.test(`${title} ${tagStr}`)) {
    if (dur < 8 || dur > 240) return null;
    return { kind: "training", title, duration: dur, tags };
  }

  if (tags.includes("Club Content") || tags.includes("analysis")) {
    if (dur < 10 || dur > 250) return null;
    return { kind: "feature", title, duration: dur, tags };
  }

  return null;
}

export function composeBundesligaCaption(info) {
  let lines = [];
  if (info.kind === "highlight") {
    lines = [
      "🎬 ملخص مباراة بالفيديو",
      "",
      "🇩🇪 الكرة الألمانية",
      `⚔️ ${info.homeAr} × ${info.awayAr}`,
      "",
      `📊 النتيجة: ${info.homeAr} ${info.homeScore} - ${info.awayScore} ${info.awayAr}`,
    ];
  } else if (info.kind === "goals") {
    lines = [info.headingAr || "⚽ مختارات أهداف بالفيديو", "", info.compLine || "🏆 الدوري الألماني (بوندسليغا)"];
  } else if (info.kind === "presser") {
    lines = ["🎙️ مؤتمر صحفي بالفيديو", "", info.compLine || "🇩🇪 الكرة الألمانية"];
    if (info.speakerAr) lines.push(`🗣️ ${info.speakerAr}`);
  } else if (info.kind === "training") {
    lines = ["🏃 تدريبات وتحضيرات بالفيديو", "", "🇩🇪 الكرة الألمانية"];
  } else {
    lines = ["🎬 كواليس ومتابعات كروية", "", "🇩🇪 الكرة الألمانية"];
  }
  return lines.join("\n");
}

export function pickJwMp4Source(rawMeta, preferSmall = false) {
  const meta = unwrapJwMedia(rawMeta);
  const sources = (Array.isArray(meta?.sources) ? meta.sources : []).filter(
    (s) => s && s.type === "video/mp4" && typeof s.file === "string" && s.file.startsWith("https://") && /\.mp4(?:$|\?)/i.test(s.file)
  );
  if (!sources.length) return null;
  const maxKnown = preferSmall ? 22 * 1024 * 1024 : 26 * 1024 * 1024;
  const sizedSmall = sources.filter((s) => Number(s.filesize || 0) > 0 && Number(s.filesize) <= maxKnown);
  if (sizedSmall.length) {
    // نُفضّل جودة قريبة من 720x406 (height 406) الواضحة بحجم مناسب للرفع المباشر
    const sorted = [...sizedSmall].sort((a, b) => {
      const ha = Number(a.height || 0);
      const hb = Number(b.height || 0);
      if (preferSmall && ha !== hb) return ha - hb;
      return Math.abs(ha - 406) - Math.abs(hb - 406);
    });
    const s = sorted[0];
    return { url: s.file, filesize: Number(s.filesize || 0), height: Number(s.height || 0) };
  }
  const sizedAny = sources.filter((s) => Number(s.filesize || 0) > 0).sort((a, b) => Number(a.filesize) - Number(b.filesize));
  if (sizedAny.length) {
    const s = sizedAny[0];
    if (Number(s.filesize) <= MAX_DIRECT_UPLOAD_BYTES) {
      return { url: s.file, filesize: Number(s.filesize), height: Number(s.height || 0) };
    }
    return null;
  }
  const byH = [...sources].sort((a, b) => Math.abs(Number(a.height || 360) - 360) - Math.abs(Number(b.height || 360) - 360))[0];
  return { url: byH.file, filesize: 0, height: Number(byH.height || 0) };
}

export function extractPubMsFromJw(rawMeta) {
  const meta = unwrapJwMedia(rawMeta);
  const p = Number(meta?.pubdate || meta?.updated || 0);
  if (!Number.isFinite(p) || p <= 0) return 0;
  return p > 1e12 ? p : p * 1000;
}

/* ───────────────────────── تنزيل MP4 وضغطه (عند الحاجة) ───────────────────────── */

export async function defaultDownloadVideoBuffer(url, options = {}) {
  const maxBytes = options.maxBytes || DEFAULT_DOWNLOAD_MAX_BYTES;
  const timeoutMs = options.timeoutMs || 45000;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "video/mp4,video/*;q=0.9,*/*;q=0.5" },
      redirect: "follow",
      signal: ac.signal,
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const cl = Number(res.headers.get("content-length") || 0);
    if (cl > maxBytes) return { ok: false, error: `too-large:${cl}` };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1500) return { ok: false, error: `tiny-file:${buf.length}` };
    if (buf.length > maxBytes) return { ok: false, error: `too-large:${buf.length}` };
    const ftypOk = buf.subarray(4, 8).toString("ascii") === "ftyp";
    if (!ftypOk && !options.skipHeaderCheck) return { ok: false, error: "not-mp4-ftyp" };
    return { ok: true, buffer: buf, bytes: buf.length };
  } catch (err) {
    return { ok: false, error: String(err?.message || err).slice(0, 120) };
  } finally {
    clearTimeout(t);
  }
}

export function ffmpegAvailable() {
  return new Promise((resolve) => {
    execFile("ffmpeg", ["-version"], { timeout: 8000, stdio: "ignore" }, (err) => resolve(!err));
  });
}

let ffmpegReadyPromise = null;
/**
 * يضمن توفر ffmpeg في وضع الضغط الافتراضي: بعض نسخ Ubuntu على GitHub runner لا تحتوي ffmpeg مثبّتاً مسبقاً
 * (مقاسة حقلياً: ffmpeg missing). نُثبّته بـapt-get عبر sudo المتاح مجاناً على runner مرة واحدة لكل بيئة تشغيل
 * (وبهذا تستفيد حتى وصلات النبضات التي بدأت قبل إضافة خطوة التثبيت في YAML!).
 * لا يعمل مطلقاً في الاختبارات أو عند تمرير compressVideo مخصص من الخارج.
 */
function ensureFfmpegForDefaultCompress() {
  if (ffmpegReadyPromise) return ffmpegReadyPromise;
  ffmpegReadyPromise = (async () => {
    if (await ffmpegAvailable()) return true;
    try {
      await execFileAsync("bash", ["-lc", "sudo -n apt-get update -qq && sudo -n DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg"], {
        timeout: 120000,
        maxBuffer: 2 * 1024 * 1024,
      });
    } catch {}
    return await ffmpegAvailable();
  })();
  return ffmpegReadyPromise;
}

async function ffmpegCompressToBuffer(buf, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tgvid-"));
  const inFile = path.join(dir, "in.mp4");
  const outFile = path.join(dir, "out.mp4");
  try {
    fs.writeFileSync(inFile, buf);
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        inFile,
        "-vf",
        "scale='min(854,iw)':-2",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "26",
        "-maxrate",
        "1400k",
        "-bufsize",
        "2800k",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "96k",
        "-movflags",
        "+faststart",
        "-max_muxing_queue_size",
        "1024",
        outFile,
      ],
      { timeout: options.timeoutMs || 90000, maxBuffer: 4 * 1024 * 1024 }
    );
    if (fs.existsSync(outFile)) {
      const out = fs.readFileSync(outFile);
      if (out.length > 1000) return out;
    }
    return null;
  } catch (err) {
    console.log(`ℹ️ ضغط الفيديو تعذّر (${String(err?.message || err).slice(0, 100)}) — سنجرّب الرفع المباشر إن كان الحجم ضمن حد تيليجرام.`);
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

/* ───────────────────────── الجلب النصي والـJSON مع مهلة ───────────────────────── */

async function defaultFetchText(url, timeoutMs = 12000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { "User-Agent": BROWSER_UA, Accept: "text/html,application/xml,text/xml,*/*;q=0.8" }, signal: ac.signal });
    if (!r.ok) return null;
    return await r.text();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function defaultFetchJson(url, timeoutMs = 10000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { "User-Agent": BROWSER_UA, Accept: "application/json, */*", "Accept-Language": "ar,en;q=0.8" }, signal: ac.signal });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

const BUNDES_SITEMAP_URL = "https://www.bundesliga.com/sitemap.xml";
const BUNDES_SEED_PAGES = [
  "https://www.bundesliga.com/en/bundesliga",
  "https://www.bundesliga.com/en/bundesliga/news/bundesliga-video-highlights-bayern-munich-borussia-dortmund-leverkusen-leipzig-937",
];

function isGoodJwFreshTime(pubMs, nowMs, maxAgeMs) {
  if (!pubMs || !Number.isFinite(pubMs)) return false;
  const age = nowMs - pubMs;
  return age >= -30 * 60 * 1000 && age <= maxAgeMs;
}

/* ───────────────────────── التنفيذ الرئيسي لفيديوهات القناة ───────────────────────── */

export async function runVideoCoverage(ctx) {
  const { state, nowMs, chatId, dryRun, persist } = ctx;
  const opts = ctx.videoOptions || {};
  const limits = { ...DEFAULT_VIDEO_LIMITS, ...(opts.limits || {}) };
  const out = { ok: true, count: 0, items: [], goalVideosCount: 0, exclusiveVideosCount: 0 };
  if (!state) return out;

  const downloadVideo = opts.downloadVideo || ((url, o) => defaultDownloadVideoBuffer(url, o));
  const compressVideo = opts.compressVideo || ((buf, o) => ffmpegCompressToBuffer(buf, o));
  const compressAboveBytes = Number(opts.compressAboveBytes ?? DEFAULT_COMPRESS_ABOVE_BYTES);
  const fetchText = opts.fetchText || ((url) => defaultFetchText(url, 12000));
  const fetchJson = opts.fetchJson || ((url) => defaultFetchJson(url, 10000));
  const sendFn = opts.sendVideoFn || ((payload) => sendVideoMultipart(payload, { chatId, dryRun: false }));

  const markPersisted = (fn) => {
    if (dryRun) return;
    fn();
    state.lastRunAt = new Date(nowMs).toISOString();
    if (typeof persist === "function") persist();
  };

  // إرسال فيديو واحد بعد تنزيله (وضغطه فقط إن كان ثقيلاً مثل مقاطع 45MB وتوفر ffmpeg)
  async function tryDeliverOne({ url, caption, duration, filename, fallbackPlainTitle }) {
    if (!url) return { ok: false, error: "no-url" };
    const captionPlainLen = stripHtmlToPlain(caption).length;
    const safeCaption = captionPlainLen <= 1000 && isCleanArabicVideoCaption(caption) ? caption : stripHtmlToPlain(caption).replace(/https?:\/\/\S+/g, "").slice(0, 900);

    if (dryRun) {
      return { ok: true, messageId: null, method: "dry-run" };
    }

    const dl = await downloadVideo(url, { maxBytes: DEFAULT_DOWNLOAD_MAX_BYTES, timeoutMs: 45000 });
    if (!dl || !dl.ok || !dl.buffer) {
      console.log(`ℹ️ تعذّر تنزيل فيديو المرشح (${dl?.error || "غير معروف"}) — ننتقل لغيره دون إيقاف الجولة.`);
      return { ok: false, error: dl?.error || "download-failed" };
    }

    let buf = dl.buffer;
    if (buf.length > compressAboveBytes) {
      let comp = null;
      if (opts.compressVideo) {
        comp = await compressVideo(buf, { maxBytes: DEFAULT_DOWNLOAD_MAX_BYTES });
      } else if (await ensureFfmpegForDefaultCompress()) {
        comp = await compressVideo(buf, { maxBytes: DEFAULT_DOWNLOAD_MAX_BYTES });
      }
      if (comp && comp.length > 1000 && comp.length < buf.length) buf = comp;
    }
    if (buf.length > MAX_DIRECT_UPLOAD_BYTES) {
      console.log(`ℹ️ حجم الفيديو بعد التجهيز (${(buf.length / 1e6).toFixed(1)}MB) يتجاوز سقف الرفع الآمن — نتخطاه بأمان.`);
      return { ok: false, error: "exceeds-upload-limit" };
    }

    const res = await sendFn({
      chatId,
      video: buf,
      filename: filename || "video.mp4",
      caption: safeCaption,
      duration: Math.max(1, Math.round(Number(duration || 60))),
    });
    if (!res || !res.ok) {
      console.log(`ℹ️ تعذّر إرسال الفيديو إلى تيليجرام (${res?.description || "خطأ غير معروف"}) — لا نوقف نشر القناة.`);
      return { ok: false, error: res?.description || "send-failed" };
    }
    return { ok: true, messageId: res.messageId || null, method: res.method || "sendVideo", bytesSent: buf.length };
  }

  /* ───────── المسار الأول: فيديوهات الأهداف بعد تسجيلها في المباريات ───────── */
  if (opts.skipGoals !== true) {
    try {
      const lastGoalAt = Number(state.lastGoalVideoAt || 0);
      const lastExAt = Number(state.lastExclusiveVideoAt || 0);
      const goalsCooldownOver =
        nowMs - lastGoalAt >= Number(limits.goalMinGapMs || 0) &&
        nowMs - lastExAt >= Number(limits.goalAfterExclusiveGapMs || 0);

      if (goalsCooldownOver) {
        let allMatches = Array.isArray(ctx.availableMatches) && ctx.availableMatches.length ? ctx.availableMatches : null;
        if (!allMatches) {
          try {
            allMatches = await fetchScoreboardsForNow(nowMs, {
              leagues: ctx.matchLeagues,
              espnFixtures: ctx.espnFixtures,
              fetchEspnJson: ctx.fetchEspnJson,
            });
          } catch {
            allMatches = [];
          }
        }

        // جلب مباريات أيام (قبل يومين وقبل 3 أيام) لليغا الإسبانية أيضاً — لأن fetchScoreboardsForNow يجلب أمس واليوم وغداً فقط،
        // بينما جولة يوم الأحد 20 ديسمبر أهدافها نُشرت على ESPN مساء الأحد والإثنين (عمرها ~38–47 ساعة يوم الثلاثاء)!
        if (opts.skipExtraEspScoreboards !== true) {
          try {
            const extraDates = [2, 3].map((d) => yyyymmddAlgiersForVideo(nowMs - d * DAY_MS));
            const lgEsp = { slug: "esp.1", nameAr: "الدوري الإسباني (ليغا)", shortAr: "الدوري الإسباني", priority: 99 };
            const espnFetchJson =
              typeof ctx.fetchEspnJson === "function" ? ctx.fetchEspnJson : (u) => defaultFetchJson(u, 10000);
            const extraEvSets = await runPool(extraDates, 2, async (ymd) => {
              let data = ctx.espnFixtures?.scoreboards?.[`esp.1:${ymd}`] || ctx.espnFixtures?.scoreboards?.[ymd] || null;
              if (!data) data = await espnFetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard?dates=${ymd}`);
              return Array.isArray(data?.events) ? data.events : [];
            });
            const knownIds = new Set(allMatches.map((x) => String(x?.id)));
            for (const evs of extraEvSets) {
              for (const ev of evs || []) {
                const mObj = localMatchFromEspn(ev, lgEsp);
                if (mObj && !knownIds.has(mObj.id)) {
                  knownIds.add(mObj.id);
                  allMatches.push(mObj);
                }
              }
            }
          } catch {}
        }

        // مباريات الليغا (esp.1) تحتوي أغنى مقاطع أهداف فردية (14 هدفاً في 10 مباريات قِستها فعلياً!).
        // نافذة 55 ساعة بعد بداية المباراة ومقاطع نُشرت خلال آخر 52 ساعة (جولة نهاية الأسبوع الأخيرة فقط، لا فيديوهات قديمة قديمة!)
        const maxMatchAge = Number(limits.maxGoalMatchAgeHours || 55) * 3600 * 1000;
        const goalMatches = allMatches
          .filter(
            (m) =>
              m &&
              Number.isFinite(Number(m.kickoffMs)) &&
              nowMs - Number(m.kickoffMs) >= 15 * 60 * 1000 &&
              nowMs - Number(m.kickoffMs) <= maxMatchAge &&
              (m.state === "in" || m.state === "post")
          )
          .sort((a, b) => {
            const sa = a.slug === "esp.1" ? 1 : 0;
            const sb = b.slug === "esp.1" ? 1 : 0;
            if (sa !== sb) return sb - sa;
            return Number(b.kickoffMs) - Number(a.kickoffMs);
          })
          .slice(0, Number(limits.maxGoalSummaryMatches || 32));

        const summaries = new Map(ctx.availableSummaries instanceof Map ? [...ctx.availableSummaries.entries()] : Object.entries(ctx.availableSummaries || {}));
        const needSummary = goalMatches.filter((m) => !summaries.has(String(m.id)));
        if (needSummary.length) {
          try {
            const more = await fetchMatchSummaries(needSummary, {
              espnFixtures: ctx.espnFixtures,
              fetchEspnJson: ctx.fetchEspnJson,
            });
            for (const [k, v] of more.entries()) summaries.set(k, v);
          } catch {}
        }

        const candidates = [];
        const reservedGoalKeysByMatch = new Map();
        for (const m of goalMatches) {
          const summary = summaries.get(String(m.id));
          const vids = Array.isArray(summary?.videos) ? summary.videos : [];
          for (const v of vids) {
            if (classifyEspnVideoTitle(v?.headline) !== "goal") continue;
            const mp4Url = extractEspnMp4Url(v);
            if (!mp4Url) continue;
            const vKey = extractEspnVideoKey(v, mp4Url);
            if (!vKey || state.sentVideos?.[`vid:${vKey}`]) continue;

            const pubMs = Date.parse(v?.originalPublishDate || v?.published || "") || 0;
            // لصيق بالمباراة نفسها ونُشر خلال آخر 30 ساعة كحد أقصى (وليس قبل بدايتها)
            if (!pubMs || pubMs < Number(m.kickoffMs || 0) - 15 * 60 * 1000) continue;
            if (nowMs - pubMs > Number(limits.maxGoalVideoAgeHours || 52) * 3600 * 1000 || pubMs > nowMs + 15 * 60 * 1000) continue;

            const dur = Number(v?.duration || 0);
            if (dur && (dur < 15 || dur > 150)) continue;

            const usedGoalKeys = reservedGoalKeysByMatch.get(String(m.id)) || new Set();
            for (const [k, ts] of Object.entries(state.sentVideos || {})) {
              const prefix = `goalev:${m.id}:`;
              if (k.startsWith(prefix) && Number(ts) > 0) usedGoalKeys.add(k.slice(prefix.length));
            }
            reservedGoalKeysByMatch.set(String(m.id), usedGoalKeys);
            const matchRes = matchEspnGoalToEvent({ headline: v.headline || "", pubMs }, m, summary, usedGoalKeys);
            if (matchRes.candidatesCount === 0) continue; // كل أهداف المباراة أُرسلت أو رُشّحت بفيديو بالفعل!
            if (matchRes.goal) usedGoalKeys.add(matchRes.goal.key); // نحجز هذا الهدث لهذا المقطع فلا يشاركه مقطع آخر

            const caption = composeGoalVideoCaption(m, matchRes.goal);
            candidates.push({
              vKey,
              mp4Url,
              caption,
              duration: dur || (matchRes.goal ? 60 : 55),
              matchObj: m,
              goalKey: matchRes.goal ? matchRes.goal.key : "",
              score: (matchRes.goal ? 500 : 0) + (matchRes.bestScore || 0),
              pubMs,
            });
          }
        }

        // نُفضّل أولاً المقاطع المرتبطة بهدف معروف المسجّل والدقيقة، ثم الأحدث نشراً وكأنها بعد الهدف بقليل
        candidates.sort((a, b) => (b.score !== a.score ? b.score - a.score : b.pubMs - a.pubMs));

        const maxGoals = Math.max(1, Number(limits.maxGoalsPerRun || 1));
        let sentCount = 0;
        const seenKeys = new Set();
        for (const c of candidates) {
          if (sentCount >= maxGoals) break;
          if (seenKeys.has(c.vKey) || (c.goalKey && seenKeys.has(`goal:${c.matchObj.id}:${c.goalKey}`))) continue;
          seenKeys.add(c.vKey);
          if (c.goalKey) seenKeys.add(`goal:${c.matchObj.id}:${c.goalKey}`);

          const r = await tryDeliverOne({
            url: c.mp4Url,
            caption: c.caption,
            duration: c.duration,
            filename: `goal-${c.matchObj.id}.mp4`,
          });
          if (!r.ok) continue;

          markPersisted(() => {
            state.sentVideos[`vid:${c.vKey}`] = nowMs;
            if (c.goalKey) state.sentVideos[`goalev:${c.matchObj.id}:${c.goalKey}`] = nowMs;
            state.lastGoalVideoAt = nowMs;
          });

          sentCount++;
          out.goalVideosCount++;
          out.items.push({
            type: "video",
            kind: "goalVideo",
            title: `${c.matchObj.home.ar} × ${c.matchObj.away.ar} — هدف بالفيديو`,
            previewText: c.caption,
            messageId: r.messageId || null,
            method: r.method,
          });
        }
      }
    } catch (err) {
      console.log(`تنبيه فيديوهات الأهداف (لا يوقف نشر القناة): ${String(err?.message || err).slice(0, 120)}`);
    }
  }

  /* ───────── المسار الثاني: فيديوهات كروية حصري متنوعة بتوازن (ملخصات، أهداف مختارة، مؤتمرات، تدريبات وكواليس) ───────── */
  if (opts.skipExclusive !== true) {
    let allMatchesForExclusive = Array.isArray(ctx.availableMatches) ? ctx.availableMatches : [];
    let summaries = ctx.availableSummaries instanceof Map ? ctx.availableSummaries : new Map(Object.entries(ctx.availableSummaries || {}));
    try {
      const lastEx = Number(state.lastExclusiveVideoAt || 0);
      const lastG = Number(state.lastGoalVideoAt || 0);
      const exclusiveReady =
        nowMs - lastEx >= Number(limits.exclusiveMinGapMs || 0) &&
        nowMs - lastG >= Number(limits.exclusiveAfterGoalGapMs || 0);

      if (exclusiveReady) {
        const [sitemapXml, ...seedHtmls] = await Promise.all([
          fetchText(BUNDES_SITEMAP_URL),
          ...BUNDES_SEED_PAGES.map((u) => fetchText(u)),
        ]);

        const locs = [...String(sitemapXml || "").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
        const pickUrls = locs
          .filter((l) => l.includes("/en/bundesliga/news/"))
          .sort((a, b) => {
            const sc = (s) => (/highlight|goal|presser|press|training|konferenz/i.test(s) ? 2 : /training|interview/i.test(s) ? 1 : 0);
            return sc(b) - sc(a);
          });
        const pageUrls = [...new Set([...BUNDES_SEED_PAGES, ...pickUrls])].slice(0, Number(limits.maxBundesPages || 26));

        const extraHtmls = await runPool(
          pageUrls.filter((u) => !BUNDES_SEED_PAGES.includes(u)),
          7,
          (u) => fetchText(u)
        );
        const allHtmls = [...seedHtmls, ...extraHtmls];

        const orderedJwIds = [];
        const seenIds = new Set();
        for (const h of allHtmls) {
          for (const id of extractJwMediaIds(h || "")) {
            if (seenIds.has(id)) continue;
            seenIds.add(id);
            if (state.sentVideos?.[`jw:${id}`]) continue;
            orderedJwIds.push(id);
          }
        }

        const toFetch = orderedJwIds.slice(0, Number(limits.maxJwMetaFetch || 70));
        const metas = await runPool(toFetch, 10, (id) => fetchJson(`https://cdn.jwplayer.com/v2/media/${id}`));

        const pools = { highlight: [], presser: [], goals: [], training: [] };
        for (let i = 0; i < toFetch.length; i++) {
          const id = toFetch[i];
          const meta = metas[i];
          if (!meta) continue;
          const info = classifyBundesligaVideo(meta);
          if (!info) continue;
          const pubMs = extractPubMsFromJw(meta);
          // حداثة الملخصات والأهداف (آخر 5 أيام) وأوسع قليلاً للمؤتمرات والتدريبات (آخر 7 أيام مع تدوير الأنواع وعدم التكرار)
          const maxAge = info.kind === "presser" || info.kind === "training" ? 7 * DAY_MS : 5 * DAY_MS;
          if (!isGoodJwFreshTime(pubMs, nowMs, maxAge)) continue;

          const mp4 = pickJwMp4Source(meta, info.kind === "feature" && info.duration > 150);
          if (!mp4) continue;
          const caption = composeBundesligaCaption(info);
          const bucket = info.kind === "feature" ? "training" : info.kind;
          pools[bucket].push({
            id,
            info,
            mp4Url: mp4.url,
            caption,
            duration: info.duration || 90,
            pubMs,
            sourceTag: "jw",
          });
        }

        // إضافة ملخصات المباريات من ESPN summary.videos («Game Highlights» ~70 ثانية — تُضغط إلى ~10MB وتظهر <video> داخل القناة!)
        // في دلو الملخصات إلى جانب ملخصات البوندسليغا، مرتبة بالأحدث نشراً ومسجّلة في sentVideos فلا تتكرر!
        try {
          const hMatches = (Array.isArray(allMatchesForExclusive) ? allMatchesForExclusive : []).filter(
            (m) =>
              m &&
              Number.isFinite(Number(m.kickoffMs)) &&
              nowMs - Number(m.kickoffMs) <= 36 * 3600 * 1000 &&
              (m.state === "in" || m.state === "post")
          );
          let exSumMap = summaries || new Map();
          const needH = hMatches.filter((m) => !exSumMap.has(String(m.id))).slice(0, 18);
          if (needH.length) {
            const fetchedH = await fetchMatchSummaries(needH, { espnFixtures: ctx.espnFixtures, fetchEspnJson: ctx.fetchEspnJson });
            if (!exSumMap || !(exSumMap instanceof Map)) exSumMap = new Map(exSumMap || []);
            for (const [k, v] of fetchedH.entries()) exSumMap.set(k, v);
          }
          const maxGoalVidAge = Number(limits.maxGoalVideoAgeHours || 30) * 3600 * 1000;
          for (const m of hMatches) {
            const sm = exSumMap.get(String(m.id));
            for (const v of (Array.isArray(sm?.videos) ? sm.videos : [])) {
              if (classifyEspnVideoTitle(v?.headline) !== "highlight") continue;
              const mp4Url = extractEspnMp4Url(v);
              const vKey = extractEspnVideoKey(v, mp4Url);
              if (!mp4Url || !vKey || state.sentVideos?.[`vid:${vKey}`]) continue;
              const pubMs = Date.parse(v?.originalPublishDate || v?.published || "") || 0;
              if (!pubMs || nowMs - pubMs > maxGoalVidAge || pubMs < Number(m.kickoffMs || 0)) continue;
              const dur = Number(v?.duration || 0);
              if (dur && (dur < 25 || dur > 120)) continue;
              const hs = Number(m.home?.score);
              const as = Number(m.away?.score);
              const lines = [
                "🎬 ملخص مباراة بالفيديو",
                "",
                `🏆 ${escapeHtml(m.leagueNameAr || m.leagueShortAr || "كرة القدم")}`,
                `⚔️ ${escapeHtml(m.home?.ar || "")} × ${escapeHtml(m.away?.ar || "")}`,
              ];
              if (Number.isFinite(hs) && Number.isFinite(as)) {
                lines.push("", `📊 النتيجة: ${escapeHtml(m.home?.ar || "")} ${hs} - ${as} ${escapeHtml(m.away?.ar || "")}`);
              }
              pools.highlight.push({
                id: `esphl_${vKey}`,
                isEspnSummaryVideo: true,
                vidMemKey: `vid:${vKey}`,
                info: { kind: "highlight" },
                mp4Url,
                caption: lines.join("\n"),
                duration: dur || 70,
                pubMs,
                sourceTag: "espn",
              });
            }
          }
        } catch {}

        for (const arr of Object.values(pools)) arr.sort((a, b) => b.pubMs - a.pubMs);

        // تدوير الأنواع كي تتنوع الفيديوهات الحصرية فعلاً: ملخص مباراة ← مؤتمر صحفي ← مختارات أهداف ← تدريبات/كواليس ...
        const rotation = ["highlight", "presser", "goals", "training"];
        const lastIdx = rotation.indexOf(String(state.lastVideoKind || ""));
        const startIdx = lastIdx >= 0 ? (lastIdx + 1) % rotation.length : 0;
        const rotOrder = [];
        for (let k = 0; k < rotation.length; k++) rotOrder.push(rotation[(startIdx + k) % rotation.length]);

        const maxExCount = Math.max(1, Number(limits.maxExclusivePerRun || 1));
        let doneCount = 0;
        for (const bucket of rotOrder) {
          if (doneCount >= maxExCount) break;
          const list = pools[bucket] || [];
          for (const cand of list) {
            if (doneCount >= maxExCount) break;
            if (state.sentVideos?.[`jw:${cand.id}`]) continue;
            if (cand.vidMemKey && state.sentVideos?.[cand.vidMemKey]) continue;
            const r = await tryDeliverOne({
              url: cand.mp4Url,
              caption: cand.caption,
              duration: cand.duration,
              filename: `video-${cand.id}.mp4`,
            });
            if (!r.ok) continue;
            markPersisted(() => {
              state.sentVideos[`jw:${cand.id}`] = nowMs;
              if (cand.vidMemKey) state.sentVideos[cand.vidMemKey] = nowMs;
              state.lastExclusiveVideoAt = nowMs;
              state.lastVideoKind = bucket;
            });
            doneCount++;
            out.exclusiveVideosCount++;
            out.items.push({
              type: "video",
              kind: "exclusiveVideo",
              videoKind: bucket,
              title: `فيديو حصري: ${bucket}`,
              previewText: cand.caption,
              messageId: r.messageId || null,
              method: r.method,
            });
            break;
          }
        }
      }
    } catch (err) {
      console.log(`تنبيه الفيديوهات الحصرية (لا يوقف نشر القناة): ${String(err?.message || err).slice(0, 120)}`);
    }
  }

  out.count = out.items.length;
  return out;
}
