/**
 * خدمة «البث المباشر الرسمي والمجاني» للقناة (@SportNews2300)
 * ─────────────────────────────────────────────────────────
 * الغرض: نشر رابط المشاهدة الرسمي (على يوتيوب الرسمي للقناة الناقلة) عندما يثبت البوت أن القناة
 * الرسمية تبث مباراة كرة قدم حقيقية مباشرةً الآن، مجاناً وقانونياً.
 *
 * ممنوعات صارمة (حُفظت بكل الأدلة من اختبارات المسبارات الحقيقية على خوادم GitHub):
 * 1. لا روابط مقرصنة ولا مواقع طرف ثالث ولا بث مباشر داخل تيليجرام: الرابط فقط https://www.youtube.com/watch?v=<videoId> للبث الحي ذاته.
 * 2. لا ثقة بأي قناة غير موجودة في قائمة السماح الرسمية الثابتة (معرّف القناة channelId «UC...» الذي لا يمكن لأي حساب مقرصن تزويره،
 *    حتى لو سمّى نفسه «Web Sport» أو «مباريات اليوم»!). لا قنوات «Web Sport» المزيفة ولا «Elheddaf» ولا قنوات المحاكاة (PES/FC).
 * 3. لا نشر لمجرد رجوع HTTP 200 من صفحة /live (القنوات الرسمية تعيد 200 بصفحة القناة وفيديوهات قديمة حتى وهي لا تبث شيئاً!).
 * 4. لا نشر بالاعتماد على وجود "isLive":true في نص HTML الخام لصفحة watch — يوتيوب من خادم GitHub يحجب المشغّل
 *    (playabilityStatus: LOGIN_REQUIRED وog:title فارغ) مع بقاء "isLive":true في بطاقات الفيديوهات المقترحة الجانبية فقط!
 *    لذلك قرار «بث جارٍ الآن» يُبنى فقط على بطاقة videoRenderer واحدة مطابقة للـvideoId المطلوب ذاته:
 *      - معرّف القناة الناشرة في ownerText/longBylineText (browseId) يطابق channelId الرسمي للمصدر.
 *      - شارة البث الحي الفعلية BADGE_STYLE_TYPE_LIVE_NOW (أو iconType: LIVE / عدّاد «يشاهدون الآن» داخل نفس videoRenderer).
 *      - لا يوجد upcomingEventData ولا شارة مجدول (Upcoming) — البث القادم ليس بثاً جارياً!
 * 5. فلتر محتوى صارم يستبعد نشرات الأخبار (EPTV ترفع نشرات كل ساعة وعناوينها «نشرة أخبار» و«صباح الإخبارية» و«موجز أخبار»!),
 *    ويستبعد الاستوديوهات والبرامج الحوارية، والملخصات والإعادات (Match Highlights)، والمؤتمرات الصحفية، والتدريبات، والحفلات،
 *    ومحاكاة الألعاب (PES / eFootball / FC 26)، ومسلسلات الرسوم (Supa Strikas)، وبثوث «ردود الفعل» و«Watchalong» و«Score & Stats (No Match Footage)»
 *    التي تحمل عنوان مباراة لكنها لا تعرض صورة اللعب أصلاً!
 * 6. لا تكرار: كل بث نُشر (مفتاح yt:<videoId>) يُحفظ في state.officialLive ويُدمج في mergeStates عبر فرع bot-state ولا يُحذف إلا بعد 30 يوماً.
 * 7. حماية سرية القناة: الإرسال يتم فقط عبر publishPost التي تستخدم TELEGRAM_BOT_TOKEN من البيئة داخل runAutopost، ولا يُرسل شيء في dryRun.
 */

import { escapeHtml, publishPost } from "./telegram-common.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * قائمة السماح الرسمية فقط — تحققنا من عمل كل معرّف وعنوانه الرسمي من صفحة القناة (HTTP 200 مع externalId مطابق).
 * ملاحظة: @CAF_TV غير مستعمل لأنه أعاد 404؛ نستخدم معرّف CAF TV الرسمي الثابت.
 */
export const OFFICIAL_LIVE_SOURCES = [
  {
    key: "eptv-tv1",
    priority: 10,
    labelAr: "القناة الأولى الجزائرية (TV1 — الأرضية)",
    channelIds: ["UCrfOLgmqTZXR4h9ognJ8l-A"],
    liveUrls: [
      "https://www.youtube.com/channel/UCrfOLgmqTZXR4h9ognJ8l-A/live",
      "https://www.youtube.com/channel/UCrfOLgmqTZXR4h9ognJ8l-A/streams",
    ],
    noteAr: "",
  },
  {
    key: "eptv-tv6",
    priority: 20,
    labelAr: "القناة السادسة الجزائرية (الشبابية — TV6)",
    channelIds: ["UCH-rFWLREmt-EAoTzKkyWnw", "UCbSoaITcj1UwoqJfBhvIZZA"],
    liveUrls: [
      "https://www.youtube.com/channel/UCH-rFWLREmt-EAoTzKkyWnw/live",
      "https://www.youtube.com/channel/UCH-rFWLREmt-EAoTzKkyWnw/streams",
      "https://www.youtube.com/channel/UCbSoaITcj1UwoqJfBhvIZZA/live",
      "https://www.youtube.com/channel/UCbSoaITcj1UwoqJfBhvIZZA/streams",
    ],
    noteAr: "",
  },
  {
    key: "eptv-tv4",
    priority: 30,
    labelAr: "القناة الرابعة الجزائرية (الأمازيغية — TV4)",
    channelIds: ["UCVBSxvlLjuuH_quuGOzs4RQ"],
    liveUrls: [
      "https://www.youtube.com/channel/UCVBSxvlLjuuH_quuGOzs4RQ/live",
      "https://www.youtube.com/channel/UCVBSxvlLjuuH_quuGOzs4RQ/streams",
    ],
    noteAr: "",
  },
  {
    key: "eptv-main",
    priority: 40,
    labelAr: "التلفزيون الجزائري — المؤسسة العمومية للتلفزيون الجزائري (القناة الرسمية)",
    channelIds: ["UCoAqxtPwSGstLWHo4ANgujQ"],
    liveUrls: [
      "https://www.youtube.com/channel/UCoAqxtPwSGstLWHo4ANgujQ/live",
      "https://www.youtube.com/channel/UCoAqxtPwSGstLWHo4ANgujQ/streams",
    ],
    noteAr: "",
  },
  {
    key: "caf-tv",
    priority: 50,
    labelAr: "CAF TV — قناة الاتحاد الإفريقي لكرة القدم الرسمية",
    channelIds: ["UCr5K057x3mHroPHsNk9OiwA"],
    liveUrls: [
      "https://www.youtube.com/channel/UCr5K057x3mHroPHsNk9OiwA/live",
      "https://www.youtube.com/channel/UCr5K057x3mHroPHsNk9OiwA/streams",
    ],
    noteAr: "البث مجاني من القناة الرسمية لـCAF؛ قد تطبّق المنصة قيود مشاهدة حسب البلد بحسب حقوق النقل في مسابقات محددة.",
  },
  {
    key: "fifa",
    priority: 60,
    labelAr: "FIFA — قناة الاتحاد الدولي لكرة القدم الرسمية",
    channelIds: ["UCpcTrCXblq78GZrTUTLWeBw"],
    liveUrls: [
      "https://www.youtube.com/channel/UCpcTrCXblq78GZrTUTLWeBw/live",
      "https://www.youtube.com/channel/UCpcTrCXblq78GZrTUTLWeBw/streams",
    ],
    noteAr: "",
  },
];

export const ALL_OFFICIAL_CHANNEL_IDS = new Set(
  OFFICIAL_LIVE_SOURCES.flatMap((s) => s.channelIds || [])
);

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * مرشّح استبعاد المحتوى غير المسموح: نشرات الأخبار، الاستوديوهات، البرامج، الملخصات، الإعادات، المحاكاة،
 * المؤتمرات والتدريبات والحفلات، استوديوهات الراديو والواتش ألون (ردود الفعل) التي لا تعرض صورة اللعب.
 * ملاحظة تقنية: لا نستخدم \b بجوار الحروف العربية لأنها ليست \w في محرك JS؛ نستخدم \b فقط لكلمات لاتينية كاملة.
 */
const FORBIDDEN_PATTERNS = [
  // نشرات وبرامج أخبار
  /نشرة|نشرات|أخبار|اخبار|موجز|جريدة الأخبار|صباح الإخبارية|الأحوال الجوية|\bjournal(?:\s|$)|\bnews\b/i,
  // استوديوهات وحوارات وبرامج «عن المباراة» لا «المباراة» نفسها
  /استوديو|ستوديو|\bstudio\b|برنامج|حلقة|الفريق الدولي|ضربة البداية|100%\s*فوت|وقت إضافي|ما قبل المباراة|ما بعد المباراة|\bpre[- ]?match\b|\bpost[- ]?match\b|\btalk\s?show\b/i,
  /تحليل|analysis|تفاعل مع المباراة|ردود الفعل|\breact(?:s|ion|ions)?\b|\bwatch\s?along\b|watch-along/i,
  /مؤتمر|ندوة صحفي|صحفي[ةً]?\s+(?:للمدرب|للاعب)|\bpress\s+conference\b|\binterview\b|مقابلة صحفية|حوار خاص|تصريحات|حديث خاص/i,
  /تدريب|مران|\btraining\b|كواليس|خلف الكواليس|\bbehind the scenes\b|وثائقي|\bdocumentary\b|\bpreview\b|توقعات المباراة|مباراة اليوم توقعات/i,
  // ملخصات وإعادات وأهداف مسجلة (CAF ينشر «Match Highlights» كثيراً ولا يجوز اعتباره مباراة حية)
  /ملخص|ملخّص|ملخصات|highlights?|\brecap\b|إعادة|اعادة|إعادات|\breplay\b|résumé|resume\b|إعادة بث|بث مسجل|أهداف المباراة|أجمل الأهداف/i,
  // محاكاة الألعاب الإلكترونية
  /محاكاة|\bpes\b|efootball|\be football\b|\bfc\s?2[456]\b|fifa\s?(?:1[89]|2[0-6])|gameplay|\bgaming\b|\besports\b|لعبة فيديو/i,
  // بث صوتي فقط أو شاشة نتائج وأرقام بلا صورة مباراة (ظهر فعلياً بعنوان: Score & Stats (No Match Footage))
  /no match footage|score\s*&\s*stats|score\s+and\s+stats|صوت فقط|تعليق صوتي|بدون صورة|لا توجد صورة|راديو|radio\b|(?<![a-z])fm(?![a-z])/i,
  // ترفيه ومسلسلات وحفلات وكرتون (مثلاً بث كرتون Supa Strikas المسمى Soccer Marathon)
  /مسلسل|مسلسلات|كرتون|أنيمي|انمي|supa strikas|cartoon|ترفيه|مهرجان|حفل غنائي|أغنية|حفل موسيقي|افتتاح المهرجان|احتفالية|\bfilm\b|مسرحية/i,
];

/**
 * علامات إيجابية صريحة أن العنوان هو «مباراة» كرة قدم (لا مجرد كلمة «مباشر» على قناة فضائية تبث مسلسلاً!).
 */
const POSITIVE_MATCH_PATTERNS = [
  /مباراة|مباريات|مواجهة|ديربي|دربي/i,
  /(?:^|[\s|–—\-:/])ضد(?:[\s|–—\-:/]|$)|🆚/u,
  /(?:^|[\s|–—\-:/])vs\.?(?=[\s|–—\-:/]|$)/i,
  /(?:^|[\s|–—\-:/])contre(?=[\s|–—\-:/]|$)/i,
  /(?:^|[\s|–—\-:/])match(?=[\s|–—\-:/]|$)/i,
];

/**
 * يفحص هل عنوان البث الحي عنوان «مباراة كرة قدم فعلية» أم محتوى آخر مرفوض.
 * يُرجع { ok: boolean, reason: string }.
 */
export function classifyOfficialLiveTitle(title) {
  const t = String(title || "").replace(/\s+/g, " ").trim();
  if (!t) return { ok: false, reason: "empty-title" };
  for (const re of FORBIDDEN_PATTERNS) {
    if (re.test(t)) return { ok: false, reason: "forbidden-content" };
  }
  const positive = POSITIVE_MATCH_PATTERNS.some((re) => re.test(t));
  if (!positive) return { ok: false, reason: "no-match-signal" };
  return { ok: true, reason: "match-title" };
}

/* ───────────── ماسح JSON متوازن الأقواس يتجاهل النصوص والتهريب ───────────── */

function isEscaped(str, idx) {
  let backslashes = 0;
  for (let i = idx - 1; i >= 0 && str[i] === "\\"; i--) backslashes++;
  return backslashes % 2 === 1;
}

function readBalancedJsonString(text, startIdx) {
  if (text[startIdx] !== "{") return null;
  let depth = 0;
  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && !isEscaped(text, i)) {
      // نتخطى السلسلة النصية كلها دفعة واحدة بسرعة وأمان
      i++;
      while (i < text.length) {
        if (text[i] === '"' && !isEscaped(text, i)) break;
        i++;
      }
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(startIdx, i + 1);
    }
  }
  return null;
}

function extractYtInitialData(html) {
  const markers = ["var ytInitialData =", "ytInitialData =", '"ytInitialData":'];
  for (const marker of markers) {
    let from = 0;
    while (true) {
      const idx = html.indexOf(marker, from);
      if (idx === -1) break;
      from = idx + marker.length;
      const braceIdx = html.indexOf("{", from);
      if (braceIdx === -1 || braceIdx - from > 40) continue;
      const raw = readBalancedJsonString(html, braceIdx);
      if (!raw) continue;
      try {
        return JSON.parse(raw);
      } catch {}
    }
  }
  return null;
}

function walkJson(node, visit, seen = new WeakSet()) {
  if (!node || typeof node !== "object" || seen.has(node)) return;
  seen.add(node);
  visit(node);
  for (const k of Object.keys(node)) {
    walkJson(node[k], visit, seen);
  }
}

function readText(obj) {
  if (!obj || typeof obj !== "object") return "";
  if (typeof obj.simpleText === "string") return obj.simpleText;
  if (typeof obj.content === "string") return obj.content;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => (r && typeof r.text === "string" ? r.text : "")).join("");
  return "";
}

function ownerChannelIdOf(vr) {
  const fromOwner = vr?.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId;
  const fromLong = vr?.longBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId;
  return String(fromOwner || fromLong || "");
}

/**
 * يستخرج فقط بطاقات videoRenderer التي تعرِض بثاً مباشراً جارياً الآن داخل هذه البطاقة تحديداً.
 * مهم جداً: لا يقرأ أي "isLive":true عام من HTML، ولا يعتمد إطلاقاً على تحويل /live لأن صفحات القنوات
 * تعرض فيديوهات مسجلة قديمة على صفحتها!
 */
export function extractLiveVideoRenderers(html, allowedChannelIds) {
  const data = extractYtInitialData(String(html || ""));
  if (!data) return [];
  const allow = allowedChannelIds ? new Set(allowedChannelIds) : null;
  const out = new Map();

  walkJson(data, (node) => {
    const vr = node.videoRenderer;
    if (!vr || typeof vr.videoId !== "string" || !/^[\w-]{11}$/.test(vr.videoId)) return;

    const channelId = ownerChannelIdOf(vr);
    if (allow && (!channelId || !allow.has(channelId))) return;

    const badgesStr = JSON.stringify(vr.badges || []);
    const vcText = readText(vr.viewCountText);
    const hasLiveBadge = badgesStr.includes('"BADGE_STYLE_TYPE_LIVE_NOW"') || badgesStr.includes('"iconType":"LIVE"');
    const hasWatchingCounter = /\bwatching\b|يشاهد|يشاهدون الآن/i.test(vcText);
    const hasUpcoming =
      Boolean(vr.upcomingEventData) ||
      badgesStr.includes("UPCOMING") ||
      JSON.stringify(vr.badges || {}).includes("سيبدأ") ||
      /upcoming|premieres in/i.test(JSON.stringify(vr.viewCountText || {}) + " " + JSON.stringify(vr.title?.accessibility || {}));

    if (!hasUpcoming && (hasLiveBadge || hasWatchingCounter)) {
      const title = readText(vr.title).trim();
      if (!out.has(vr.videoId)) {
        out.set(vr.videoId, { videoId: vr.videoId, channelId, title });
      }
    }
  });

  return [...out.values()];
}

/* ───────────── المرحلة الأولى: جمع المرشحين من صفحات القناة الرسمية فقط ───────────── */

function pickCandidateTitle(obj) {
  if (!obj || typeof obj !== "object") return "";
  const direct = readText(obj.title) || readText(obj.headline);
  if (direct) return direct;
  const lmTitle = obj.metadata?.lockupMetadataViewModel?.title;
  if (lmTitle) {
    if (typeof lmTitle.content === "string") return lmTitle.content;
    const t = readText(lmTitle);
    if (t) return t;
  }
  return "";
}

/**
 * يستخرج مرشحي videoId من HTML لصفحة /live أو /streams للقناة الرسمية نفسها، مرتبين حسب أولوية الظهور.
 * هذه مجرد «مرشحون» للفحص ولا يُنشر منها شيء مباشرةً.
 */
export function extractOfficialPageCandidates(html, finalUrl, channelIds) {
  const htmlStr = String(html || "");
  const allowed = new Set(channelIds || []);
  const candidates = new Map();
  let rank = 0;

  const push = (videoId, title, liveHint, ownerChannelId) => {
    if (!/^[\w-]{11}$/.test(String(videoId || ""))) return;
    // إن عرفنا أن الكائن منشور لقناة أخرى مختلفة عن مصادر السماح لهذه القناة، نستبعده فوراً
    if (ownerChannelId && allowed.size && !allowed.has(ownerChannelId)) return;
    if (title && !classifyOfficialLiveTitle(title).ok) return;
    const prev = candidates.get(videoId);
    const item = {
      videoId,
      title: title || prev?.title || "",
      liveHint: Boolean(liveHint || prev?.liveHint),
      rank: prev ? prev.rank : rank++,
    };
    candidates.set(videoId, item);
  };

  // 1) إن حوّل يوتيوب رابط /live تلقائياً إلى watch?v=<id> فهذا هو بث القناة المباشر الحالي
  const fu = String(finalUrl || "");
  const liveRedirect = fu.match(/[?&]v=([\w-]{11})(?:[&#]|$)/);
  if (liveRedirect) {
    candidates.set(liveRedirect[1], { videoId: liveRedirect[1], title: "", liveHint: true, rank: -1 });
    rank++;
  }

  // 2) استخراج الكائن المحيط بكل videoId بتوازن الأقواس (لقراءة العنوان وشارة Live من نفس البطاقة لا من غيرها)
  const re = /"videoId"\s*:\s*"([\w-]{11})"/g;
  let m;
  let matchesProcessed = 0;
  while ((m = re.exec(htmlStr)) !== null && matchesProcessed < 600 && candidates.size < 80) {
    matchesProcessed++;
    const pos = m.index;
    const vid = m[1];
    // إن مرّرنا بالفيديو من قبل في موضع أقرب مع بياناته فلا داعي لتكرار قراءة كائن قد يحوي الفيديو مضمّناً
    if (candidates.has(vid) && candidates.get(vid).parsed) continue;

    // رجوع للخلف للعثور على بداية الكائن JSON المباشر الذي يحوي هذا المفتاح
    let balance = 0;
    let start = -1;
    const lowerBound = Math.max(0, pos - 6000);
    for (let i = pos; i >= lowerBound; i--) {
      const ch = htmlStr[i];
      if (ch === "}" && !isEscaped(htmlStr, i)) balance++;
      else if (ch === "{" && !isEscaped(htmlStr, i)) {
        if (balance === 0) { start = i; break; }
        balance--;
      }
    }

    if (start >= 0) {
      const rawObj = readBalancedJsonString(htmlStr, start);
      if (rawObj) {
        try {
          const obj = JSON.parse(rawObj);
          const title = pickCandidateTitle(obj);
          const ownerId = ownerChannelIdOf(obj);
          const objStr = rawObj.length <= 40000 ? rawObj : rawObj.slice(0, 40000);
          const liveHint =
            objStr.includes('"BADGE_STYLE_TYPE_LIVE_NOW"') ||
            objStr.includes('"iconType":"LIVE"');
          // فيديو مسجّل له مدة نهائية أو تاريخ نشر سابق ولا شارة بث حي في كائنه -> ليس بثاً جارياً الآن
          const lenText = readText(obj.lengthText).trim();
          const hasFixedDuration = /^\d{1,2}:\d{2}(:\d{2})?$/.test(lenText);
          const hasPublishedTime = Boolean(readText(obj.publishedTimeText).trim());
          if ((hasFixedDuration || hasPublishedTime) && !liveHint) continue;
          if (candidates.get(vid)) candidates.get(vid).parsed = true;
          push(vid, title, liveHint, ownerId);
          const rec = candidates.get(vid);
          if (rec) rec.parsed = true;
          continue;
        } catch {}
      }
    }

    push(vid, "", false, "");
  }

  // 3) مرشحون إضافيون بأقل أولوية من روابط /watch?v= الظاهرة في HTML إن لم تلتقطها عقد JSON السابقة
  if (candidates.size < 80) {
    // الصيغة الأكثر شيوعاً في روابط يوتيوب: /watch?v=<id>
    const cleanRe = /watch\?v=([\w-]{11})/g;
    let lm;
    while ((lm = cleanRe.exec(htmlStr)) !== null && candidates.size < 80) {
      const vid = lm[1];
      if (!candidates.has(vid)) push(vid, "", false, "");
    }
  }

  const arr = [...candidates.values()].map(({ parsed, ...rest }) => rest);
  // المرشحون الذين فيهم شارة بث حي أولاً ثم حسب ترتيب ظهورهم (يوتيوب يعرض البث المباشر في أعلى تبويب /streams)
  arr.sort((a, b) => Number(b.liveHint) - Number(a.liveHint) || a.rank - b.rank);
  return arr;
}

/* ───────────── الرسالة الرسمية والنشر ───────────── */

export function composeOfficialLivePost(item) {
  const title = String(item.title || "").replace(/\s+/g, " ").trim().slice(0, 220);
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(item.videoId)}`;
  const lines = [
    "🔴 <b>مباراة مباشرة الآن — بث رسمي ومجاني</b>",
    "",
    `⚽ ${escapeHtml(title)}`,
    "",
    `📺 الناقل الرسمي: <b>${escapeHtml(item.channelLabel)}</b>`,
    "",
    "👇 <b>رابط المشاهدة المباشرة (على قناة الناقل الرسمية على يوتيوب):</b>",
    watchUrl,
    "",
  ];
  if (item.noteAr) {
    lines.push(`ℹ️ ${escapeHtml(item.noteAr)}`);
  } else {
    lines.push("✅ تم التأكد الآن أن هذا البث يجري مباشرةً على القناة الرسمية (مجاناً وقانونياً، بلا وسطاء ولا قرصنة).");
  }
  lines.push("🔗 المشاهدة على موقع يوتيوب الرسمي للناقل — لا يُرفع الفيديو داخل تيليجرام ولا معاينة تلقائية للرابط.");
  return {
    text: lines.join("\n"),
    disablePreview: true,
  };
}

/**
 * الدالة الرئيسية التي تستدعيها runAutopost كل جولة:
 * - تعمل في التشغيل الحقيقي تلقائياً (mode auto/news) ولا تعمل في اختبارات RSS ما لم تُطلب صراحة.
 * - لا تُرسل أكثر من maxPostsPerRun رسالة بث في الجولة الواحدة (افتراضياً رسالة واحدة).
 * - لا تعدّل state نهائياً في dryRun، ولا ترسل عند فشل الشبكة أو غياب الدليل المباشر.
 */
export async function runOfficialLiveCoverage(ctx = {}, options = {}) {
  const state = ctx.state || {};
  const nowMs = Number(ctx.nowMs || Date.now());
  const chatId = ctx.chatId;
  const dryRun = Boolean(ctx.dryRun);
  const persist = typeof ctx.persist === "function" ? ctx.persist : () => {};

  const sources = Array.isArray(options.sources) ? options.sources : OFFICIAL_LIVE_SOURCES;
  const fetchImpl = options.fetchImpl || ((url, init) => globalThis.fetch(url, init));
  const publishFn = options.publishFn || publishPost;
  const timeoutMs = Number(options.timeoutMs || 10000);
  const recheckMs = Number(options.recheckMs ?? 20 * 60 * 1000);
  const maxPostsPerRun = Math.max(1, Number(options.maxPostsPerRun || 1));
  const maxCandidatesPerSource = Number(options.maxCandidatesPerSource || 4);
  const maxVerifyTotal = Number(options.maxVerifyTotal || 16);

  const sentMap = state.officialLive && typeof state.officialLive === "object" ? state.officialLive : {};
  const checkMap = state.officialLiveChecks && typeof state.officialLiveChecks === "object" ? state.officialLiveChecks : {};

  const orderedSources = [...sources].sort((a, b) => Number(a.priority || 50) - Number(b.priority || 50));

  async function fetchHtml(url) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        headers: {
          "User-Agent": UA,
          "Accept-Language": "ar,ar-DZ;q=0.9,fr;q=0.7,en;q=0.6",
          Cookie: "SOCS=CAI",
        },
        redirect: "follow",
        signal: ac.signal,
      });
      if (!res || !res.ok) return null;
      return { text: await res.text(), finalUrl: res.url || url };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // 1) جلب صفحات المصادر الرسمية بالتوازي (أي فشل شبكي في قناة لا يوقف بقية القنوات ولا يوقف البوت أبداً)
  const sourceResults = await Promise.all(
    orderedSources.map(async (source) => {
      const urls = Array.isArray(source.liveUrls) && source.liveUrls.length ? source.liveUrls : [];
      const pages = await Promise.all(urls.map((u) => fetchHtml(u)));
      const pool = new Map();
      for (const p of pages) {
        if (!p || !p.text) continue;
        const cands = extractOfficialPageCandidates(p.text, p.finalUrl, source.channelIds);
        for (const c of cands) {
          if (pool.has(c.videoId)) {
            const ex = pool.get(c.videoId);
            ex.liveHint = ex.liveHint || c.liveHint;
            if (!ex.title && c.title) ex.title = c.title;
          } else {
            pool.set(c.videoId, { ...c });
          }
        }
      }
      const list = [...pool.values()]
        .filter((c) => !sentMap[`yt:${c.videoId}`])
        .filter((c) => {
          const lastCheck = Number(checkMap[`yt:${c.videoId}`] || 0);
          return !(lastCheck && nowMs - lastCheck < recheckMs);
        })
        .slice(0, maxCandidatesPerSource)
        .map((c) => ({ ...c, source }));
      return list;
    })
  );

  const candidatesToVerify = sourceResults.flat().slice(0, maxVerifyTotal);

  // 2) الفحص الحاسم لكل مرشح: صفحة البحث الرسمية بفلتر «بث مباشر الآن» + شارة LIVE_NOW داخل بطاقة هذا الفيديو ذاته
  const verified = await Promise.all(
    candidatesToVerify.map(async (cand) => {
      const searchUrl =
        `https://www.youtube.com/results?search_query=${encodeURIComponent(cand.videoId)}&sp=EgJAAQ%3D%3D&hl=ar&gl=DZ`;
      const page = await fetchHtml(searchUrl);
      if (!page || !page.text) return { cand, live: null, transient: true };

      const matches = extractLiveVideoRenderers(page.text, cand.source.channelIds);
      const found = matches.find((m) => m.videoId === cand.videoId);
      if (!found) return { cand, live: null };

      // فلتر المحتوى الصارم على عنوان البث الفعلي الظاهر الآن (قد يكون عنوان RSS أو القناة القديم مختلفاً)
      const cls = classifyOfficialLiveTitle(found.title || cand.title);
      if (!cls.ok) return { cand, live: null };

      return {
        cand,
        live: {
          videoId: cand.videoId,
          channelId: found.channelId,
          title: (found.title || cand.title).trim(),
          channelLabel: cand.source.labelAr,
          sourceKey: cand.source.key,
          noteAr: cand.source.noteAr || "",
        },
      };
    })
  );

  const items = [];
  const sentIdsThisRun = new Set();

  for (const entry of verified) {
    if (!entry.live) {
      // خطأ شبكة عابر يُعاد فحصه فوراً في الجولة التالية؛ أما الفيديو غير الحي فيُؤجل فحصه مدة recheckMs
      if (!dryRun && !entry.transient) checkMap[`yt:${entry.cand.videoId}`] = nowMs;
      continue;
    }
    if (items.length >= maxPostsPerRun) continue;
    if (sentIdsThisRun.has(entry.live.videoId) || sentMap[`yt:${entry.live.videoId}`]) continue;

    const post = composeOfficialLivePost(entry.live);
    let res = { ok: false };
    try {
      res = await publishFn(post, { chatId, dryRun });
    } catch (err) {
      res = { ok: false, description: String(err?.message || err).slice(0, 120) };
    }

    if (res && res.ok) {
      sentIdsThisRun.add(entry.live.videoId);
      items.push({
        type: "official-live",
        title: entry.live.title,
        channelLabel: entry.live.channelLabel,
        videoId: entry.live.videoId,
        watchUrl: `https://www.youtube.com/watch?v=${entry.live.videoId}`,
        previewText: post.text,
        messageId: res.messageId || null,
      });
      if (!dryRun) {
        sentMap[`yt:${entry.live.videoId}`] = nowMs;
        checkMap[`yt:${entry.live.videoId}`] = nowMs;
      }
    } else if (!dryRun) {
      checkMap[`yt:${entry.live.videoId}`] = nowMs;
    }
  }

  if (!dryRun) {
    if (!state.officialLive || typeof state.officialLive !== "object") state.officialLive = {};
    if (!state.officialLiveChecks || typeof state.officialLiveChecks !== "object") state.officialLiveChecks = {};
    for (const [k, v] of Object.entries(sentMap)) {
      if (nowMs - Number(v || 0) <= 30 * DAY_MS) state.officialLive[k] = Number(v);
    }
    for (const [k, v] of Object.entries(checkMap)) {
      if (nowMs - Number(v || 0) <= DAY_MS) state.officialLiveChecks[k] = Number(v);
    }
    persist();
  }

  return {
    ok: true,
    count: items.length,
    items,
    checkedCount: candidatesToVerify.length,
  };
}
