#!/usr/bin/env node
/**
 * فحص استطلاعي مؤقت (لا يُنشر منه أي شيء في تيليجرام ولا يُدمج في main)
 * لمعرفة مصادر بيانات المباريات الحية واستخراج نص المقال الكامل من GitHub Runners.
 */

import { parseRssFeed } from "./lib/telegram-common.mjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function note(title, msg) {
  const clean = String(msg).replace(/[\r\n]+/g, " ⏎ ").slice(0, 2900);
  console.log(`::notice title=${title}::${clean}`);
}

async function getText(url, headers = {}, ms = 12000) {
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": UA, "Accept-Language": "ar,en;q=0.8", ...headers },
      redirect: "follow",
      signal: AbortSignal.timeout(ms),
    });
    const t = await r.text();
    return { ok: r.ok, status: r.status, text: t };
  } catch (e) {
    return { ok: false, status: 0, text: e.message };
  }
}

// 1) اختبار ESPN scoreboard للدوريات الكبرى + السعودي + هل يدعم العربية؟
const espnLeagues = ["eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "uefa.champions", "ksa.1"];
const espnLines = [];
let samplePreEvent = null;
let sampleLiveOrPostEvent = null;

for (const slug of espnLeagues) {
  const r = await getText(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?lang=ar&region=ar`);
  if (!r.ok) {
    espnLines.push(`${slug}: HTTP ${r.status} (${r.text.slice(0, 40)})`);
    continue;
  }
  try {
    const j = JSON.parse(r.text);
    const evs = j.events || [];
    const st = evs.map((e) => e.status?.type?.state || "?");
    espnLines.push(`${slug}: ${evs.length} مباراة (pre=${st.filter((x) => x === "pre").length}, in=${st.filter((x) => x === "in").length}, post=${st.filter((x) => x === "post").length})`);
    for (const e of evs) {
      const comp = e.competitions?.[0];
      const teams = (comp?.competitors || []).map((c) => `${c.homeAway}:${c.team?.displayName || c.team?.name}`).join(" vs ");
      if (e.status?.type?.state === "pre" && !samplePreEvent) samplePreEvent = { id: e.id, slug, date: e.date, teams };
      if ((e.status?.type?.state === "in" || e.status?.type?.state === "post") && !sampleLiveOrPostEvent) sampleLiveOrPostEvent = { id: e.id, slug, state: e.status?.type?.state, teams };
      if (evs.indexOf(e) < 1) espnLines.push(`   عيّنة: ${e.date} | ${teams} | الحالة: ${e.status?.type?.description} (${e.status?.type?.name})`);
    }
  } catch (err) {
    espnLines.push(`${slug}: خطأ تحليل JSON (${err.message})`);
  }
}
note("ESPN — الدوريات الكبرى والسعودي بالعربية؟", espnLines.join("\n"));
note("ESPN — مباراة لم تبدأ (pre)", samplePreEvent ? JSON.stringify(samplePreEvent) : "لا توجد مباراة pre اليوم");

// 2) تفاصيل مباراة ESPN (summary): تشكيلة، أهداف، بطاقات، VAR/تسلل، إحصائيات التسلل
for (const [tag, ev] of [["مباراة قادمة pre", samplePreEvent], ["مباراة جارية أو منتهية", sampleLiveOrPostEvent]]) {
  if (!ev) continue;
  const r = await getText(`https://site.api.espn.com/apis/site/v2/sports/soccer/${ev.slug}/summary?event=${ev.id}&lang=ar&region=ar`);
  if (!r.ok) {
    note(`ESPN Summary (${tag})`, `HTTP ${r.status}`);
    continue;
  }
  const j = JSON.parse(r.text);
  const topKeys = Object.keys(j);
  const info = [
    `المفاتيح العليا: ${topKeys.join(",")}`,
  ];
  // تشكيلات داخل boxscore.players أو rosters أو header.competitions.lineups
  const comp = j.header?.competitions?.[0];
  info.push(`header.competitions[0] keys: ${Object.keys(comp || {}).join(",")}`);
  const hasLineupsInComp = Array.isArray(comp?.competitors?.[0]?.lineups) ? comp.competitors[0].lineups.length : 0;
  info.push(`competitors[0].lineups length = ${hasLineupsInComp}`);
  if (Array.isArray(j.rosters) && j.rosters.length) {
    const r0 = j.rosters[0];
    const sampleP = r0.roster?.[0] || {};
    info.push(`rosters[0].team = ${r0.team?.displayName} | عدد roster = ${r0.roster?.length} | مثال لاعب: ${JSON.stringify(sampleP.athlete?.displayName || sampleP)} | starter=${sampleP.starter} | position=${sampleP.position?.abbreviation || sampleP.position?.name}`);
  }
  const boxPlayers = j.boxscore?.players?.[0];
  if (boxPlayers) {
    info.push(`boxscore.players[0].statistics count = ${boxPlayers.statistics?.length} | عناوين الإحصائيات: ${JSON.stringify((boxPlayers.statistics || []).map((s) => s.labels || s.names))}`);
    const lineups = boxPlayers.lineups || [];
    info.push(`boxscore.players[0].lineups = ${lineups.length}`);
  }
  // الأحداث الهامة keyEvents
  const ke = j.keyEvents || j.commentary || [];
  info.push(`keyEvents count = ${j.keyEvents?.length || 0} | commentary count = ${j.commentary?.length || 0}`);
  const types = [...new Set((j.keyEvents || []).map((x) => x.type?.text || x.type?.name || "?"))];
  info.push(`أنواع keyEvents: ${types.join(" | ")}`);
  for (const k of (j.keyEvents || []).slice(0, 8)) {
    info.push(`  حدث: [${k.clock?.displayValue || ""}] type=${k.type?.text || k.type?.name} | ${String(k.text || k.shortText || "").slice(0, 140)}`);
  }
  const teamBox = j.boxscore?.teams || [];
  if (teamBox.length) {
    info.push(`إحصائيات الفرق (boxscore.teams): ${JSON.stringify((teamBox[0]?.statistics || []).map((s) => `${s.label || s.name}=${s.displayValue}`))}`);
  }
  note(`ESPN Summary تفصيلي (${tag}: ${ev.teams})`, info.join("\n"));
}

// 3) Sofascore من GitHub Runner؟
const today = new Date().toISOString().slice(0, 10);
const ssHeaders = { Referer: "https://www.sofascore.com/", Origin: "https://www.sofascore.com" };
const ss1 = await getText(`https://www.sofascore.com/api/v1/sport/football/scheduled-events/${today}`, ssHeaders);
note("Sofascore scheduled-events", `HTTP ${ss1.status} | ${ss1.text.slice(0, 350)}`);
if (ss1.ok) {
  try {
    const j = JSON.parse(ss1.text);
    const evs = (j.events || []).filter((e) => {
      const st = e.status?.type;
      return st === "inprogress" || st === "finished" || st === "notstarted";
    });
    const inplay = (j.events || []).filter((e) => e.status?.type === "inprogress").slice(0, 1);
    const preBig = (j.events || []).filter((e) => e.status?.type === "notstarted" && (e.tournament?.category?.name || "").match(/England|Spain|Italy|Germany|France|Saudi/i)).slice(0, 1);
    const targetEv = inplay[0] || preBig[0] || evs[0];
    if (targetEv) {
      note("Sofascore عينة مباراة", `id=${targetEv.id} | status=${targetEv.status?.type} | ${targetEv.homeTeam?.name} (${targetEv.homeTeam?.nameAR || ""}) vs ${targetEv.awayTeam?.name} | start=${new Date(targetEv.startTimestamp * 1000).toISOString()}`);
      const [inc, lin] = await Promise.all([
        getText(`https://www.sofascore.com/api/v1/event/${targetEv.id}/incidents`, ssHeaders),
        getText(`https://www.sofascore.com/api/v1/event/${targetEv.id}/lineups`, ssHeaders),
      ]);
      if (inc.ok) {
        const ij = JSON.parse(inc.text);
        const arr = ij.incidents || [];
        const types = {};
        for (const x of arr) {
          const k = `${x.incidentType}${x.incidentClass ? "/" + x.incidentClass : ""}${x.reason ? "(" + x.reason + ")" : ""}`;
          types[k] = (types[k] || 0) + 1;
        }
        const samples = arr.filter((x) => x.incidentType === "goal" || x.incidentType === "card" || x.incidentType === "varDecision").slice(0, 4);
        note("Sofascore incidents", `عدد الأحداث=${arr.length} | أنواعها: ${JSON.stringify(types)} | عينات: ${JSON.stringify(samples).slice(0, 1100)}`);
      } else note("Sofascore incidents", `HTTP ${inc.status} | ${inc.text.slice(0, 150)}`);
      if (lin.ok) {
        const lj = JSON.parse(lin.text);
        note("Sofascore lineups", `confirmed=${lj.confirmed} | formation home=${lj.home?.formation} | أول لاعبين home: ${JSON.stringify((lj.home?.players || []).slice(0, 3).map((p) => ({ name: p.player?.name, nameAR: p.player?.nameAR, pos: p.position, min: p.player?.jerseyNumber })))} | باقي المفاتيح في lj: ${Object.keys(lj).join(",")}`);
      } else note("Sofascore lineups", `HTTP ${lin.status} | ${lin.text.slice(0, 150)}`);
    }
  } catch (e) {
    note("Sofascore خطأ تحليل", e.message);
  }
}

// 4) FotMob؟
const ymd = today.replace(/-/g, "");
const fm = await getText(`https://www.fotmob.com/api/matches?date=${ymd}&timezone=Africa%2FAlgiers`, { Referer: "https://www.fotmob.com/" });
note("FotMob /api/matches", `HTTP ${fm.status} | ${fm.text.slice(0, 300)}`);

// 5) استخراج نص المقال الكامل + og:image من صفحات كووورة وسكاي نيوز وRT الحية
function extractParagraphs(html) {
  // نُسقط السكريبتات والستايل ثم نلتقط فقرات <p>
  const cleaned = String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, " ");
  const ps = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    const p = m[1]
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&")
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&rsquo;/g, "’")
      .replace(/&laquo;/g, "«")
      .replace(/&raquo;/g, "»")
      .replace(/\s+/g, " ")
      .trim();
    if (p.length >= 45) {
      ps.push(p);
    }
  }
  const uniq = [...new Set(ps)];
  return uniq.filter((p, i) => !uniq.slice(0, i).some((q) => p.includes(q.slice(0, 60)) || q.includes(p.slice(0, 60))));
}

for (const [label, url] of [
  ["كووورة RSS", "https://feeds.footballco.com/kooora/feed/6p5bsxot7te8yick"],
  ["سكاي نيوز RSS", "https://www.skynewsarabia.com/web/rss/sport.xml"],
  ["RT سبورت RSS", "https://arabic.rt.com/rss/sport/"],
]) {
  const rss = await getText(url);
  if (!rss.ok) { note(`نص المقال ${label}`, `RSS فشل HTTP ${rss.status}`); continue; }
  const items = parseRssFeed(rss.text, label).slice(0, 3);
  for (const it of items.slice(0, 2)) {
    const page = await getText(it.link);
    if (!page.ok) { note(`صفحة مقال ${label}`, `HTTP ${page.status} على ${it.link.slice(0, 90)}`); continue; }
    const ogMatch = page.text.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || page.text.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    const jsonLdBody = page.text.match(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    let bodyFromJson = "";
    if (jsonLdBody) {
      try { bodyFromJson = JSON.parse(`"${jsonLdBody[1]}"`); } catch { bodyFromJson = jsonLdBody[1]; }
    }
    const paras = extractParagraphs(page.text);
    const joinedParas = paras.join(" ");
    note(`صفحة مقال كاملة (${label}): ${it.title.slice(0, 55)}`, `RSS summary طوله=${it.summary.length} حرف | RSS img=${it.imageUrl ? "نعم" : "لا"} | og:image=${ogMatch ? ogMatch[1].slice(0, 100) : "لا"} | articleBody طوله=${bodyFromJson.length} | عدد فقرات p الطويلة=${paras.length} ومجموع حروفها=${joinedParas.length} | أول فقرات: ${joinedParas.slice(0, 1100)}`);
  }
}
