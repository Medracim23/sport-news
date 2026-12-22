/**
 * تغطية التشكيلات الرسمية قبل المباريات والتغطية الحية لأحداث المباريات الجارية — بالاعتماد الحصري على بيانات ESPN الرسمية.
 * المصادر مجرّبة فعلياً على خوادم GitHub Actions (probe1–probe6):
 * - جدول المباريات حسب اليوم: https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates=YYYYMMDD
 *   (يوم واحد YYYYMMDD فقط وبدون limit: النطاق YYYYMMDD-YYYYMMDD يرجع 400، وscoreboard بلا dates يرجع أحدث جولة قديمة!).
 * - تفاصيل المباراة: https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/summary?event={id}
 *
 * قواعد الصدق الصارمة:
 * - التشكيلة تُنشر فقط إن كانت حالة المباراة pre (قبل الانطلاق) ولدى كل فريق 11 أساسياً starter === true في summary.rosters.
 * - لا تشكيلة قبل يوم من اللقاء: نمرّر المباريات القريبة من الانطلاق (~150 دقيقة كنافذة بحث فقط)، والشرط الحاسم وجود 11+11 رسمياً.
 * - نادي اللاعب/المسجّل يُؤخذ من بيانات المباراة الحالية (ev.team و match.home/away)، وليس من قاموس ثابت قديم.
 * - استثناء مثبت في Own Goal: ev.team في ESPN هو الفريق المستفيد صاحب الهدف في النتيجة (مثال Lech Poznan)،
 *   أما اللاعب الذي سجّله في مرماه ففريقه هو الفريق المكتوب في ev.text ("Own Goal by Nathan Zohoré, Ferencváros. ...")،
 *   لذلك نعرض اسمه مع فريقه الحقيقي في النص ولا ننسبه أبداً للفريق المستفيد!
 * - لا اختلاق لأي هدف أو مسجل أو دقيقة أو بطاقة أو تسلل: الأهداف والبطاقات من keyEvents، والتسلل وإلغاء الأهداف من commentary.
 */

import { escapeHtml, stripHtmlToPlain } from "./telegram-common.mjs";
import {
  LIVE_LEAGUES,
  arabicPlayerName,
  arabicTeamName,
  positionGroupAr,
  normLookupKey,
  transliterateLatinName,
} from "./football-dictionary.mjs";
import { runPool } from "./article-body.mjs";

export const DAY_MS = 24 * 60 * 60 * 1000;
const ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer";

const TEAM_PREFIX_TOKENS_RE = /\b(?:fc|cf|ac|as|sk|sc|fk|sv|tsg|vfb|rb|afc|rcd|rc|ss|ssc|club|cd|ud|cp|gd|1\.)\b/gi;

/**
 * اسم الفريق بالعربية — من القاموس (الذي يدعم الحروف المشددة والساكنة والبديلة)، وإلا كتابة نطقه بحروف عربية (بلا أي حرف إنجليزي).
 */
export function teamArName(rawName) {
  const raw = String(rawName || "").trim();
  if (!raw) return "";
  if (/[\u0621-\u064A]/.test(raw) && !/[A-Za-z]/.test(raw)) return raw;
  const direct = arabicTeamName(raw);
  if (direct) return direct;
  const simplified = raw.replace(TEAM_PREFIX_TOKENS_RE, " ").replace(/\s+/g, " ").trim();
  if (simplified && simplified !== raw) {
    const hit = arabicTeamName(simplified);
    if (hit) return hit;
  }
  const cleaned = simplified || raw.replace(/\./g, " ").replace(/\s+/g, " ").trim();
  const tr = transliterateLatinName(cleaned || raw);
  return tr && !/[A-Za-z]/.test(tr) ? tr : "الفريق";
}

export function getAlgiersDateYYYYMMDD(ms) {
  try {
    const s = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Algiers",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(ms)); // "2026-12-22"
    return s.replace(/-/g, "");
  } catch {
    const d = new Date(ms + 3600 * 1000);
    return d.toISOString().slice(0, 10).replace(/-/g, "");
  }
}

export function formatAlgiersTime(isoOrMs) {
  const t = typeof isoOrMs === "string" ? Date.parse(isoOrMs) : Number(isoOrMs);
  if (!Number.isFinite(t)) return "";
  try {
    return new Intl.DateTimeFormat("ar-DZ", {
      timeZone: "Africa/Algiers",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(t));
  } catch {
    const d = new Date(t + 3600 * 1000);
    return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  }
}

async function fetchEspnJsonDefault(url, timeoutMs = 12000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "application/json, */*",
        "Accept-Language": "ar,en;q=0.8",
      },
      redirect: "follow",
      signal: ac.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const fetchEspnJson = fetchEspnJsonDefault;

function normalizeMatchFromEspn(ev, leagueInfo) {
  const id = String(ev?.id || "");
  if (!id) return null;
  const state = ev?.status?.type?.state || "";
  if (!["pre", "in", "post"].includes(state)) return null;

  const comp = ev?.competitions?.[0] || {};
  const comps = Array.isArray(comp.competitors) ? comp.competitors : [];
  const homeObj = comps.find((c) => c.homeAway === "home") || comps[0] || {};
  const awayObj = comps.find((c) => c.homeAway === "away") || comps[1] || {};
  if (!homeObj.team || !awayObj.team) return null;

  const homeRaw = homeObj.team.displayName || homeObj.team.shortDisplayName || homeObj.team.name || "";
  const awayRaw = awayObj.team.displayName || awayObj.team.shortDisplayName || awayObj.team.name || "";

  return {
    id,
    slug: leagueInfo.slug,
    leagueNameAr: leagueInfo.nameAr,
    leagueShortAr: leagueInfo.shortAr,
    leaguePriority: leagueInfo.priority || 80,
    state,
    kickoffMs: Date.parse(ev.date || ""),
    dateIso: ev.date || "",
    statusDetail: ev.status?.type?.shortDetail || ev.status?.type?.detail || "",
    home: {
      id: String(homeObj.team?.id || homeObj.id || ""),
      altId: String(homeObj.id || ""),
      raw: homeRaw,
      ar: teamArName(homeRaw || homeObj.team?.shortDisplayName || ""),
      score: Number.isFinite(Number(homeObj.score)) ? Number(homeObj.score) : 0,
      scoreRaw: homeObj.score ?? "0",
    },
    away: {
      id: String(awayObj.team?.id || awayObj.id || ""),
      altId: String(awayObj.id || ""),
      raw: awayRaw,
      ar: teamArName(awayRaw || awayObj.team?.shortDisplayName || ""),
      score: Number.isFinite(Number(awayObj.score)) ? Number(awayObj.score) : 0,
      scoreRaw: awayObj.score ?? "0",
    },
  };
}

/**
 * جلب مباريات البطولات العشر المختارة لأمس واليوم وغداً بتوقيت الجزائر عبر scoreboard?dates=YYYYMMDD لكل يوم على حدة.
 */
export async function fetchScoreboardsForNow(nowMs, options = {}) {
  const leagues = options.leagues || LIVE_LEAGUES;
  const ymds = [
    getAlgiersDateYYYYMMDD(nowMs - DAY_MS),
    getAlgiersDateYYYYMMDD(nowMs),
    getAlgiersDateYYYYMMDD(nowMs + DAY_MS),
  ].filter((v, i, a) => v && a.indexOf(v) === i);

  const jobs = [];
  for (const lg of leagues) {
    for (const ymd of ymds) jobs.push({ lg, ymd });
  }

  const fixtures = options.espnFixtures || null;
  const fetchJson = options.fetchEspnJson || fetchEspnJsonDefault;

  const results = await runPool(jobs, options.concurrency || 8, async ({ lg, ymd }) => {
    if (fixtures) {
      if (fixtures.scoreboards) {
        const data = fixtures.scoreboards[`${lg.slug}:${ymd}`] ?? fixtures.scoreboards[ymd] ?? null;
        return { lg, data };
      }
      return { lg, data: null };
    }
    const url = `${ESPN_BASE}/${lg.slug}/scoreboard?dates=${ymd}`;
    const data = await fetchJson(url);
    return { lg, data };
  });

  const map = new Map();
  for (const { lg, data } of results) {
    const events = Array.isArray(data?.events) ? data.events : [];
    for (const ev of events) {
      const m = normalizeMatchFromEspn(ev, lg);
      if (!m) continue;
      if (Number.isFinite(m.kickoffMs) && Math.abs(m.kickoffMs - nowMs) > 4.5 * DAY_MS) continue;
      const prev = map.get(m.id);
      if (!prev) map.set(m.id, m);
      else {
        // نبقى بأحدث نسخة حالة (in أهم من pre، وpost أهم من in/pre)
        const rank = (s) => (s === "post" ? 3 : s === "in" ? 2 : 1);
        if (rank(m.state) >= rank(prev.state)) map.set(m.id, m);
      }
    }
  }

  return [...map.values()];
}

/**
 * جلب summary للمباريات المطلوبة: المسار المجرّب هو /sports/soccer/{slug}/summary?event={id} (يحتاج slug البطولة!).
 */
export async function fetchMatchSummaries(matches, options = {}) {
  const fetchJson = options.fetchEspnJson || fetchEspnJsonDefault;
  const fixtures = options.espnFixtures || null;

  const summaries = new Map();
  await runPool(matches, options.concurrency || 5, async (m) => {
    let data = null;
    if (fixtures) {
      data = fixtures.summaries ? fixtures.summaries[String(m.id)] || null : null;
    } else {
      if (m.slug) {
        data = await fetchJson(`${ESPN_BASE}/${m.slug}/summary?event=${encodeURIComponent(m.id)}`);
      }
      if (!data) {
        data = await fetchJson(`${ESPN_BASE}/summary?event=${encodeURIComponent(m.id)}`);
      }
    }
    if (data) summaries.set(String(m.id), data);
  });
  return summaries;
}

/* ───────────── 1) التشكيلات الأساسية الرسمية (pre فقط، 11+11) ───────────── */

function getPlayerDisplayName(entry) {
  const a = entry?.athlete || entry || {};
  return a.displayName || a.fullName || a.shortname || entry?.displayName || "";
}

function findRosterForSide(summary, match, sideKey) {
  const rosters = Array.isArray(summary?.rosters) ? summary.rosters : [];
  const target = match[sideKey] || {};
  const wantHomeAway = sideKey === "home" ? "home" : "away";
  const targetIds = [target.id, target.altId].filter(Boolean).map(String);

  return (
    rosters.find((r) => r?.homeAway === wantHomeAway || r?.team?.homeAway === wantHomeAway) ||
    rosters.find((r) => {
      const rid = r?.team?.id !== undefined && r?.team?.id !== null ? String(r.team.id) : "";
      return rid && targetIds.includes(rid);
    }) ||
    rosters.find((r) => {
      const arName = teamArName(r?.team?.displayName || r?.team?.name || "");
      return arName && (arName === target.ar || normLookupKey(r?.team?.displayName || "") === normLookupKey(target.raw || ""));
    }) ||
    null
  );
}

function findFormationForSide(summary, match, sideKey, rosterObj) {
  const extractF = (v) => {
    const s = typeof v === "string" ? v : (v?.summary || v?.displayName || v?.value || "");
    const m = String(s || "").trim().match(/^\d+-\d+(?:-\d+){0,2}$/);
    return m ? m[0] : "";
  };
  const direct = extractF(rosterObj?.formation);
  if (direct) return direct;

  const playersBx = Array.isArray(summary?.boxscore?.players) ? summary.boxscore.players : [];
  const target = match[sideKey] || {};
  const wantHomeAway = sideKey === "home" ? "home" : "away";
  for (const bp of playersBx) {
    if (!bp) continue;
    const sideMatch =
      bp.homeAway === wantHomeAway ||
      bp.team?.homeAway === wantHomeAway ||
      (bp.team?.id !== undefined && String(bp.team.id) === String(target.id || ""));
    if (sideMatch) {
      const f = extractF(bp.formation);
      if (f) return f;
    }
  }
  return "";
}

export function extractLineupForSide(summary, match, sideKey) {
  const r = findRosterForSide(summary, match, sideKey);
  const rosterArr = Array.isArray(r?.roster) ? r.roster : [];
  const starters = rosterArr.filter((p) => p && p.starter === true);

  const formation = findFormationForSide(summary, match, sideKey, r);
  const groups = { goalkeeper: [], defender: [], midfielder: [], forward: [] };
  const allNames = [];

  for (const p of starters) {
    const nameRaw = getPlayerDisplayName(p);
    if (!nameRaw) continue;
    const grp = positionGroupAr(p?.position);
    const arName = arabicPlayerName(nameRaw);
    const cleanAr = arName && !/[A-Za-z]/.test(arName) ? arName : transliterateLatinName(nameRaw);
    groups[grp].push(cleanAr);
    allNames.push(cleanAr);
  }

  return {
    startersCount: starters.length,
    formation,
    groups,
    allNames,
  };
}

/**
 * بناء نص منشور التشكيلة: الحارس والدفاع والوسط والهجوم بأسمائهم العربية + الخطة إن توفرت (وحذف سطرها إن غابت).
 */
export function composeLineupText(match, homeLineup, awayLineup) {
  const timeStr = formatAlgiersTime(match.dateIso || match.kickoffMs);
  const lines = [
    "📋 التشكيلة الأساسية الرسمية",
    "",
    `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr || "كرة القدم")}`,
    "",
    `⚽ ${escapeHtml(match.home.ar)} 🆚 ${escapeHtml(match.away.ar)}`,
  ];
  if (timeStr) lines.push("", `🕐 الانطلاق: ${timeStr} بتوقيت الجزائر`);

  const sideSection = (titleLabel, lu) => {
    const header = lu.formation
      ? `🔹 ${titleLabel} (خطة ${escapeHtml(lu.formation)}):`
      : `🔹 ${titleLabel}:`;
    const out = [header];
    const labels = [
      ["goalkeeper", "🧤 الحارس"],
      ["defender", "🛡️ الدفاع"],
      ["midfielder", "⚙️ الوسط"],
      ["forward", "🎯 الهجوم"],
    ];
    for (const [k, label] of labels) {
      const arr = lu.groups[k] || [];
      if (arr.length) out.push(`${label}: ${arr.map(escapeHtml).join("، ")}`);
    }
    return out.join("\n");
  };

  lines.push("", sideSection(`تشكيلة ${escapeHtml(match.home.ar)}`, homeLineup));
  lines.push("", sideSection(`تشكيلة ${escapeHtml(match.away.ar)}`, awayLineup));
  lines.push("", "🔥 مباراة مرتقبة بعد قليل — ننقل لكم أهدافها وأحداثها لحظة بلحظة هنا في القناة!");

  return lines.join("\n");
}

/* ───────────── 2) أحداث المباريات الجارية ───────────── */

function clockSeconds(ev) {
  if (ev?.clock?.value !== undefined && ev.clock.value !== null && Number.isFinite(Number(ev.clock.value))) {
    return Number(ev.clock.value);
  }
  if (ev?.time?.value !== undefined && ev.time.value !== null && Number.isFinite(Number(ev.time.value))) {
    return Number(ev.time.value);
  }
  const disp = String(ev?.clock?.displayValue || ev?.time?.displayValue || "");
  const parts = disp.match(/(\d+)(?:\+(\d+))?/);
  return parts ? Number(parts[1]) * 60 + (parts[2] ? Number(parts[2]) * 60 : 0) : 0;
}

function clockLabel(ev) {
  const disp = String(ev?.clock?.displayValue || ev?.time?.displayValue || "").trim();
  if (disp && /\d/.test(disp)) return disp.replace(/\s+/g, "");
  const sec = clockSeconds(ev);
  return sec > 0 ? `${Math.max(1, Math.ceil(sec / 60))}'` : "—";
}

function formatScoreLine(match) {
  const h = Number.isFinite(Number(match.home.score)) ? match.home.score : match.home.scoreRaw;
  const a = Number.isFinite(Number(match.away.score)) ? match.away.score : match.away.scoreRaw;
  return `${match.home.ar} ${h} - ${a} ${match.away.ar}`;
}

function teamArFromEventTeam(match, teamObj) {
  const raw = teamObj?.displayName || teamObj?.name || "";
  if (teamObj?.id !== undefined && teamObj?.id !== null && String(teamObj.id) !== "") {
    const tid = String(teamObj.id);
    if (tid === String(match.home.id) || (match.home.altId && tid === String(match.home.altId))) return match.home.ar;
    if (tid === String(match.away.id) || (match.away.altId && tid === String(match.away.altId))) return match.away.ar;
  }
  const tAr = teamArName(raw);
  return tAr || match.home.ar || "الفريق";
}

/**
 * قراءة النتيجة من نص الهدف ("Goal! Chelsea 0, Aston Villa 2." / "Lech Poznań 1, Ferencváros 0.")
 * وإرجاعها مرتبة على فريقي المباراة في match.home / match.away (للتحقق وتصحيح النتيجة لحظة الهدف).
 */
export function parseScoreNumbersFromText(text, match) {
  const t = String(text || "");
  const found = [...t.matchAll(/([A-Za-zÀ-ÖØ-öø-ÿ'&.\s-]{2,55}?)\s+(\d+),\s*([A-Za-zÀ-ÖØ-öø-ÿ'&.\s-]{2,55}?)\s+(\d+)/g)];
  if (!found.length) return null;
  const last = found[found.length - 1];
  const team1 = String(last[1] || "").split(/[.!]/).pop().trim();
  const team2 = String(last[3] || "").trim();
  const s1 = Number(last[2]);
  const s2 = Number(last[4]);
  if (!team1 || !team2) return null;

  const n1 = normLookupKey(team1);
  const n2 = normLookupKey(team2);
  const homeNorms = [normLookupKey(match.home.raw), normLookupKey(match.home.ar), teamArName(team1) === match.home.ar ? match.home.ar : ""].filter(Boolean);
  const awayNorms = [normLookupKey(match.away.raw), normLookupKey(match.away.ar)].filter(Boolean);
  const t1Ar = teamArName(team1);
  const t2Ar = teamArName(team2);

  const isHome = (n, ar) => (n && homeNorms.some((h) => h && (n === h || (n.length >= 4 && h.includes(n)) || (h.length >= 4 && n.includes(h))))) || (ar && ar === match.home.ar);
  const isAway = (n, ar) => (n && awayNorms.some((a) => a && (n === a || (n.length >= 4 && a.includes(n)) || (a.length >= 4 && n.includes(a))))) || (ar && ar === match.away.ar);

  if (isHome(n1, t1Ar) && isAway(n2, t2Ar)) return { h: s1, a: s2 };
  if (isAway(n1, t1Ar) && isHome(n2, t2Ar)) return { h: s2, a: s1 };
  return null;
}

export function scoreFromGoalText(text, match) {
  const s = parseScoreNumbersFromText(text, match);
  if (!s) return null;
  return `${match.home.ar} ${s.h} - ${s.a} ${match.away.ar}`;
}

function scoreLineForEvent(ev, match) {
  const s = parseScoreNumbersFromText(ev?.text, match);
  if (s) return `${match.home.ar} ${s.h} - ${s.a} ${match.away.ar}`;
  return formatScoreLine(match);
}

function getParticipantName(ev, idx) {
  const p = Array.isArray(ev?.participants) ? ev.participants[idx] : null;
  return String(p?.athlete?.displayName || p?.athlete?.name || p?.displayName || "").trim();
}

const ASSIST_SUFFIX_RE = /\s+(?:following|after|from)\b[\s\S]*$/i;

function getAssistName(ev) {
  const p1 = getParticipantName(ev, 1);
  if (p1) return p1;
  const txt = String(ev?.text || "");
  const m = txt.match(/Assisted by\s+([^.]+?)(?:\.|\s+following\b|\s+after\b|$)/i);
  if (m && m[1]) {
    let name = m[1].trim().replace(ASSIST_SUFFIX_RE, "").trim();
    // لا نأخذ شيئاً فيه أرقام أو جمل طويلة
    if (name.length >= 3 && name.length <= 50 && !/\d/.test(name)) return name;
  }
  return "";
}

/**
 * استخراج الأهداف (بما فيها "Goal - Header" و"Goal" وأهداف الجزاء وأهداف حدثت مع تأكيد VAR)،
 * وأهداف مرماها (مع نسبتها لفريق اللاعب نفسه لا المستفيد)، والطرد الأحمر (ونوع صفراء ثانية)، والبطاقات الصفراء.
 */
export function parseKeyEvents(summary, match) {
  const ke = Array.isArray(summary?.keyEvents) ? summary.keyEvents : [];
  const out = [];
  const seenLocal = new Set();

  for (const ev of ke) {
    if (!ev) continue;
    const typeText = String(ev.type?.text || "");
    const typeSlug = String(ev.type?.type || "");
    const clock = clockLabel(ev);
    const teamLabel = teamArFromEventTeam(match, ev.team);
    const pNameRaw = getParticipantName(ev, 0);
    const playerAr = pNameRaw ? arabicPlayerName(pNameRaw) : "";

    const isOwnGoal = typeText === "Own Goal" || typeSlug === "own-goal" || /^Own Goal/i.test(ev.text || "");
    const isMissedPen = /missed|saved|penalty miss|penalty saved|shootout/i.test(`${typeText} ${typeSlug}`) && ev.scoringPlay !== true;
    const isGoal =
      !isOwnGoal &&
      !isMissedPen &&
      (GOAL_TYPE_SET.has(typeText) ||
        /^Goal\b/i.test(typeText) ||
        typeSlug.startsWith("goal") ||
        typeText === "Penalty - Scored" ||
        (ev.scoringPlay === true && !/Substitution|Kickoff|Half/i.test(typeText)));

    if (isOwnGoal) {
      // ev.team هو الفريق المستفيد؛ فريق اللاعب الحقيقي هو بعد الفاصلة في: "Own Goal by Nathan Zohoré, Ferencváros. Lech Poznań 1, Ferencváros 0."
      const txt = String(ev.text || "");
      const om = txt.match(/^Own Goal by\s+(.+?),\s*(.+?)\.\s+/i) || txt.match(/^Own Goal by\s+(.+?),\s*(.+)$/i);
      const ownPlayerRaw = pNameRaw || (om ? om[1].trim() : "");
      const ownClubRaw = om ? om[2].trim() : "";

      let ownClubAr = "";
      if (ownClubRaw) {
        // نعتمد اسم نادي اللاعب نفسه الوارد بعد الفاصلة في ev.text، لا ev.team (المستفيد من الهدف)!
        const candAr = teamArName(ownClubRaw);
        ownClubAr = candAr === match.away.ar ? match.away.ar : candAr === match.home.ar ? match.home.ar : candAr;
      }

      const key = `og:${ev.id || ev.clock?.value || clock}:${normLookupKey(ownPlayerRaw || txt)}`;
      if (seenLocal.has(key)) continue;
      seenLocal.add(key);

      const playerClean = ownPlayerRaw
        ? arabicPlayerName(ownPlayerRaw)
        : playerAr;
      const lines = [
        "⚽ هدف في مرماه!",
        "",
        `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr)}`,
        `⚔️ ${escapeHtml(match.home.ar)} × ${escapeHtml(match.away.ar)}`,
        "",
        playerClean
          ? `👤 اللاعب الذي سجّله في مرماه: ${escapeHtml(playerClean)}${ownClubAr ? ` (لاعب ${escapeHtml(ownClubAr)})` : ""}`
          : `⚽ هدف عكسي أُهدي في مرمى أصحابه`,
        `⏱️ الدقيقة: ${escapeHtml(clock)}`,
        "",
        `📊 النتيجة الآن: ${escapeHtml(scoreLineForEvent(ev, match))}`,
      ];
      out.push({ key, kind: "ownGoal", sortSec: clockSeconds(ev), text: lines.join("\n") });
      continue;
    }

    if (isGoal) {
      const key = `g:${ev.id || ev.clock?.value || clock}:${normLookupKey(pNameRaw || ev.text)}`;
      if (seenLocal.has(key)) continue;
      seenLocal.add(key);

      let title = "⚽ هدف!";
      if (/Penalty - Scored|Penalty/i.test(typeText) || /from the penalty spot|penalty/i.test(ev.text || "")) title = "⚽ هدف من ركلة جزاء!";
      else if (/Header/i.test(typeText)) title = "⚽ هدف بضربة رأس رائعة!";
      else if (/Free[- ]?kick/i.test(typeText)) title = "⚽ هدف رائع من ركلة حرة مباشرة!";
      if (/Goal confirmed following VAR Review/i.test(ev.text || "") || ev.type?.text === "Goal - VAR") {
        title = "⚽ هدف مؤكد بعد مراجعة حكم الفيديو!";
      }

      const assistRaw = getAssistName(ev);
      const assistAr = assistRaw ? arabicPlayerName(assistRaw) : "";

      const lines = [
        title,
        "",
        `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr)}`,
        `⚔️ ${escapeHtml(match.home.ar)} × ${escapeHtml(match.away.ar)}`,
        "",
        playerAr
          ? `⚽ المسجّل: ${escapeHtml(playerAr)} (${escapeHtml(teamLabel)})`
          : `🏟️ لصالح فريق: ${escapeHtml(teamLabel)}`,
      ];
      if (assistAr && !/[A-Za-z]/.test(assistAr)) {
        lines.push(`🎯 صناعة الهدف: ${escapeHtml(assistAr)}`);
      }
      lines.push(`⏱️ الدقيقة: ${escapeHtml(clock)}`, "", `📊 النتيجة الآن: ${escapeHtml(scoreLineForEvent(ev, match))}`);

      out.push({ key, kind: "goal", sortSec: clockSeconds(ev), text: lines.join("\n") });
      continue;
    }

    if (typeText === "Red Card" || typeSlug === "red-card" || typeSlug === "second-yellow-card") {
      const key = `r:${ev.id || ev.clock?.value || clock}:${normLookupKey(pNameRaw || ev.text)}`;
      if (seenLocal.has(key)) continue;
      seenLocal.add(key);
      const secondYellow = /second yellow/i.test(ev.text || "") || typeSlug === "second-yellow-card";
      const lines = [
        secondYellow ? "🟥 طرد! بطاقة صفراء ثانية ثم بطاقة حمراء!" : "🟥 بطاقة حمراء — طرد لاعب!",
        "",
        `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr)}`,
        `⚔️ ${escapeHtml(match.home.ar)} × ${escapeHtml(match.away.ar)}`,
        "",
        playerAr
          ? `👤 اللاعب المطرود: ${escapeHtml(playerAr)} (${escapeHtml(teamLabel)})`
          : `🏟️ الطرد على فريق: ${escapeHtml(teamLabel)}`,
        `⏱️ الدقيقة: ${escapeHtml(clock)}`,
        "",
        `📊 النتيجة الآن: ${escapeHtml(formatScoreLine(match))}`,
      ];
      out.push({ key, kind: "red", sortSec: clockSeconds(ev), text: lines.join("\n") });
      continue;
    }

    if (typeText === "Yellow Card" || typeSlug === "yellow-card") {
      const key = `y:${ev.id || ev.clock?.value || clock}:${normLookupKey(pNameRaw || ev.text)}`;
      if (seenLocal.has(key)) continue;
      seenLocal.add(key);
      out.push({
        key,
        kind: "yellow",
        sortSec: clockSeconds(ev),
        line: `بطاقة صفراء على ${escapeHtml(playerAr || "أحد اللاعبين")}${teamLabel ? ` (${escapeHtml(teamLabel)})` : ""} — الدقيقة ${escapeHtml(clock)}`,
      });
    }
  }

  return out;
}

const GOAL_TYPE_SET = new Set(["Goal", "Goal - Header", "Goal - Free-kick", "Goal - Volley", "Goal - Penalty", "Penalty - Scored", "Penalty"]);

/**
 * استخراج الأهداف الملغاة بقرار حكم الفيديو وحالات التسلل من commentary الحقيقي.
 * الحقائق الموثقة من probe4:
 * - حالات التسلل في commentary تكون type.text = "" ووقتها في time.displayValue (مثل "53'")، والنص:
 *   "Offside, Brighton and Hove Albion. Pascal Struijk is caught offside." (ولا يوجد participants فعلاً!).
 * - العناصر تُرتّب بـ sequence ولا نستخدم /var/i الخام حتى لا نطابق اسم Álvaro أو Varesanovic بالخطأ.
 */
export function parseCommentaryEvents(summary, match) {
  const list = Array.isArray(summary?.commentary) ? summary.commentary.slice() : [];
  list.sort((a, b) => Number(a?.sequence ?? 0) - Number(b?.sequence ?? 0));

  const out = [];
  const consumedKeys = new Set();
  const soloKeyFor = (c, i) => `varNoGoalSolo:${c?.sequence ?? i}`;

  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    const text = String(c?.text || "").trim();
    if (!text) continue;

    // 1) إلغاء هدف بقرار حكم الفيديو: "GOAL OVERTURNED BY VAR: ..."
    if (/^GOAL OVERTURNED BY VAR:/i.test(text)) {
      const mainKey = `varCancel:${c?.sequence ?? i}`;
      if (consumedKeys.has(mainKey)) continue;
      consumedKeys.add(mainKey);

      let playerRaw = "";
      let teamRaw = "";
      const m1 = text.match(/^GOAL OVERTURNED BY VAR:\s*(.+?)\s*\(([^)]+)\)\s*scores/i);
      if (m1) {
        playerRaw = m1[1].trim();
        teamRaw = m1[2].trim();
      } else {
        const m2 = text.match(/^GOAL OVERTURNED BY VAR:\s*(.+?)\s+scores/i);
        if (m2) playerRaw = m2[1].trim();
      }

      const alsoKeys = [];
      for (let j = Math.max(0, i - 3); j < Math.min(list.length, i + 12); j++) {
        if (j === i) continue;
        const other = list[j];
        const t2 = String(other?.text || "").trim();
        const diff = Math.abs(Number(other?.sequence || 0) - Number(c?.sequence || 0));
        if (diff <= 15 && (/^VAR Decision:\s*No Goal/i.test(t2) || /^Goal disallowed/i.test(t2))) {
          const sKey = soloKeyFor(other, j);
          consumedKeys.add(sKey);
          alsoKeys.push(sKey);
        }
      }

      const clock = clockLabel(c);
      const pAr = playerRaw ? arabicPlayerName(playerRaw) : "";
      const tAr = teamRaw ? teamArName(teamRaw) : "";
      const lines = [
        "❌ هدف ملغٍ بعد مراجعة حكم الفيديو (VAR)!",
        "",
        `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr)}`,
        `⚔️ ${escapeHtml(match.home.ar)} × ${escapeHtml(match.away.ar)}`,
        "",
      ];
      if (pAr && tAr) lines.push(`👤 أُلغي هدف اللاعب: ${escapeHtml(pAr)} (${escapeHtml(tAr)})`);
      else if (pAr) lines.push(`👤 أُلغي هدف اللاعب: ${escapeHtml(pAr)}`);
      else lines.push("📌 أُلغي الهدف الذي احتُسب ظاهرياً في المباراة");
      lines.push(`⏱️ الدقيقة: ${escapeHtml(clock)}`, "", `📊 النتيجة الحالية: ${escapeHtml(formatScoreLine(match))}`);

      out.push({
        key: mainKey,
        alsoKeys,
        kind: "varNoGoal",
        sortSec: clockSeconds(c),
        text: lines.join("\n"),
      });
      continue;
    }

    // 1ب) سطر "VAR Decision: No Goal" منفرد إن لم يستهلكه زوج GOAL OVERTURNED
    if (/^VAR Decision:\s*No Goal/i.test(text)) {
      const sKey = soloKeyFor(c, i);
      if (consumedKeys.has(sKey)) continue;
      consumedKeys.add(sKey);
      out.push({
        key: sKey,
        kind: "varNoGoal",
        sortSec: clockSeconds(c),
        text: [
          "❌ قرار حكم الفيديو (VAR): هدف ملغٍ — لا يُحتسب الهدف!",
          "",
          `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr)}`,
          `⚔️ ${escapeHtml(match.home.ar)} × ${escapeHtml(match.away.ar)}`,
          "",
          `📊 النتيجة الحالية: ${escapeHtml(formatScoreLine(match))}`,
        ].join("\n"),
      });
      continue;
    }

    // 2) حالات التسلل الفعلية: "Offside, Brighton and Hove Albion. Pascal Struijk is caught offside."
    if (/^Offside,/i.test(text)) {
      const m = text.match(/^Offside,\s*([^.]+)\.\s*(.+?)\s+is caught offside/i);
      const teamRaw = m ? m[1].trim() : "";
      const playerRaw = m ? m[2].trim() : "";
      const pAr = playerRaw ? arabicPlayerName(playerRaw) : "";
      const cleanP = pAr && !/[A-Za-z]/.test(pAr) ? pAr : (playerRaw ? transliterateLatinName(playerRaw) : "");
      const tAr = teamRaw ? teamArName(teamRaw) : "";

      out.push({
        key: `off:${c?.sequence ?? i}`,
        kind: "offside",
        sortSec: clockSeconds(c),
        line: `حالة تسلل على ${escapeHtml(cleanP || "أحد اللاعبين")}${tAr ? ` (${escapeHtml(tAr)})` : ""} — الدقيقة ${escapeHtml(clockLabel(c))}`,
      });
    }
  }

  return out;
}

/**
 * تجميع البطاقات الصفراء وحالات التسلل في «مستجدات المباراة» واحدة لكل مباراة في الجولة.
 */
export function composeMatchDigestText(match, yellowLines, offsideLines) {
  const parts = [
    "📋 مستجدات المباراة",
    "",
    `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr)}`,
    `⚔️ ${escapeHtml(match.home.ar)} × ${escapeHtml(match.away.ar)}`,
    "",
    `📊 النتيجة الآن: ${escapeHtml(formatScoreLine(match))}`,
  ];
  if (yellowLines.length) {
    parts.push("", "🟨 البطاقات الصفراء:", ...yellowLines.map((l) => `• 🟨 ${l}`));
  }
  if (offsideLines.length) {
    parts.push("", "🚩 حالات التسلل:", ...offsideLines.map((l) => `• 🚩 ${l}`));
  }
  return parts.join("\n");
}

export function composeKickoffText(match) {
  const timeStr = formatAlgiersTime(match.dateIso || match.kickoffMs);
  const lines = [
    "🟢 انطلاق المباراة الآن!",
    "",
    `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr)}`,
    "",
    `⚽ ${escapeHtml(match.home.ar)} × ${escapeHtml(match.away.ar)}`,
  ];
  if (timeStr) lines.push("", `🕐 الانطلاق: ${timeStr} بتوقيت الجزائر`);
  lines.push("", `📊 النتيجة الآن: ${escapeHtml(formatScoreLine(match))}`, "", "🔔 ننقل لكم الأهداف والمسجّلين والبطاقات وحالات التسلل وأهداف الفيديو فور حدوثها!");
  return lines.join("\n");
}

export function composeLiveSnapshotText(match, summary) {
  const goals = parseGoalSummaryRows(summary, match);
  const lines = [
    "🔴 تغطية مباشرة الآن",
    "",
    `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr)}`,
    "",
    `⚽ ${escapeHtml(match.home.ar)} × ${escapeHtml(match.away.ar)}`,
    "",
    `📊 النتيجة الآن: ${escapeHtml(formatScoreLine(match))}`,
  ];
  if (goals.length) {
    lines.push("", "🎯 الأهداف المسجلة حتى الآن:");
    for (const g of goals) lines.push(`• ${g}`);
  }
  lines.push("", "🔔 سنواصل نقل الأهداف والبطاقات والتسلل وأهداف حكم الفيديو من هذه اللحظة لحظة بلحظة!");
  return lines.join("\n");
}

/**
 * ملخص النهاية مع النتيجة النهائية والمسجلين ودقائقهم من summary.keyEvents.
 */
export function composeFullTimeText(match, summary) {
  const goals = parseGoalSummaryRows(summary, match);
  const h = Number.isFinite(Number(match.home.score)) ? match.home.score : match.home.scoreRaw;
  const a = Number.isFinite(Number(match.away.score)) ? match.away.score : match.away.scoreRaw;
  const lines = [
    "🏁 صافرة النهاية!",
    "",
    `🏆 ${escapeHtml(match.leagueNameAr || match.leagueShortAr)}`,
    "",
    `⚽ ${escapeHtml(match.home.ar)}  ${h} - ${a}  ${escapeHtml(match.away.ar)}`,
  ];
  if (goals.length) {
    lines.push("", "🎯 المسجّلون:");
    for (const g of goals) lines.push(`• ${g}`);
  }
  return lines.join("\n");
}

function parseGoalSummaryRows(summary, match) {
  const ke = Array.isArray(summary?.keyEvents) ? summary.keyEvents : [];
  const rows = [];
  const seen = new Set();
  for (const ev of ke) {
    if (!ev) continue;
    const typeText = String(ev.type?.text || "");
    const typeSlug = String(ev.type?.type || "");
    const isOwn = typeText === "Own Goal" || typeSlug === "own-goal";
    const isGoal =
      !isOwn &&
      (GOAL_TYPE_SET.has(typeText) || /^Goal\b/i.test(typeText) || typeSlug.startsWith("goal") || ev.scoringPlay === true);
    if (!isGoal && !isOwn) continue;

    const clock = clockLabel(ev);
    const pRaw = getParticipantName(ev, 0);
    const pAr = pRaw ? arabicPlayerName(pRaw) : "";
    const teamAr = isOwn ? teamArName(match.home.raw) : teamArFromEventTeam(match, ev.team);
    const teamForRow = isOwn
      ? (() => {
          const m = String(ev.text || "").match(/^Own Goal by\s+.+?,\s*(.+?)\.\s+/i);
          return m ? teamArName(m[1].trim()) : teamArFromEventTeam(match, ev.team);
        })()
      : teamAr;
    const label = `${pAr || "هدف للفريق"} (${teamForRow}${isOwn ? " — في مرماه" : ""}) — الدقيقة ${clock}`;
    const k = `${clock}|${label}`;
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push(label);
  }
  return rows;
}

export function stripPlainPreview(str) {
  return stripHtmlToPlain(str).length;
}
