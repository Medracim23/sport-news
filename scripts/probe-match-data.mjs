#!/usr/bin/env node
/** فحص استطلاعي 6 — قائمة الأساسيين الفعليين في موسم 2026-2027 لترجمتهم للعربية بدقة + مراكز اللاعبين + Own Goal. */
import fs from "node:fs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
async function fetchTextSafe(url, ms = 10000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*" }, redirect: "follow", signal: ac.signal });
    const text = await r.text();
    clearTimeout(timer);
    return { ok: r.ok, status: r.status, text };
  } catch (e) {
    clearTimeout(timer);
    return { ok: false, status: 0, text: e.message };
  }
}
async function getJ(url) {
  const r = await fetchTextSafe(url);
  if (!r.ok) return null;
  try { return JSON.parse(r.text); } catch { return null; }
}
async function pool(items, size, worker) {
  const out = new Array(items.length);
  let idx = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (idx < items.length) { const cur = idx++; out[cur] = await worker(items[cur], cur); }
  }));
  return out;
}

const LEAGUES = [
  ["eng.1", "الإنجليزي"],
  ["esp.1", "الإسباني"],
  ["ita.1", "الإيطالي"],
  ["ger.1", "الألماني"],
  ["fra.1", "الفرنسي"],
  ["uefa.champions", "أبطال أوروبا"],
  ["uefa.europa", "الدوري الأوروبي"],
  ["ksa.1", "روشن السعودي"],
  ["tur.1", "التركي"],
];

// نجلب آخر الجولات الفعلية من scoreboard العام + 3 أيام مختلفة لضمان ظهور أكبر عدد ممكن من فرق كل بطولة (مباراتان على الأقل لكل فريق!)
const eventsByLeague = new Map();
const evRefs = [];
for (const [slug] of LEAGUES) {
  const b = await getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard`);
  const list = [];
  for (const e of b?.events || []) {
    list.push(e);
    evRefs.push({ slug, id: String(e.id) });
  }
  // إن كانت الدوريات كلها في نفس الجولة الأسبوعية نريد مباريات إضافية لضمان كل الفرق (نجرب scoreboard?dates=YYYYMM01.. اليوم عبر days? لا، scoreboard العادي يُرجع يوماً واحداً فقط!)
  eventsByLeague.set(slug, list);
}

// نأخذ أياماً حديثة متفرقة خلال ديسمبر لنغطي كل الفرق الـ20 في كل دوري!
const sampleDates = ["20261220", "20261219", "20261218", "20261217", "20261216", "20261215", "20261214", "20261213"];
const extraTasks = [];
for (const [slug] of LEAGUES) {
  for (const d of sampleDates) extraTasks.push({ slug, d });
}
const extraBoards = await pool(extraTasks, 12, (x) => getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${x.slug}/scoreboard?dates=${x.d}`));
extraBoards.forEach((b, i) => {
  for (const e of b?.events || []) {
    evRefs.push({ slug: extraTasks[i].slug, id: String(e.id) });
  }
});
const uniqEvRefs = [...new Map(evRefs.map((x) => [x.slug + ":" + x.id, x])).values()];
const summaries = await pool(uniqEvRefs, 12, (x) => getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${x.slug}/summary?event=${x.id}`));

// نجمع لكل فريق (بالاسم الإنجليزي الكامل) الأساسيين في مباراتين ليكون لدينا ~22 لاعباً لكل فريق!
const teamStarters = new Map(); // teamName -> Map(playerName -> posAbbrev)
const teamInfo = new Map(); // teamName -> { slugSet:Set, abbr }
let ownGoalSample = "";
let positionExample = "";

summaries.forEach((j, idx) => {
  if (!j) return;
  const comp = j.header?.competitions?.[0];
  const slug = uniqEvRefs[idx].slug;
  const teamById = {};
  for (const c of comp?.competitors || []) {
    const name = c.team?.displayName;
    if (name) {
      teamById[c.team.id] = name;
      if (!teamInfo.has(name)) teamInfo.set(name, { slugs: new Set(), abbr: c.team?.abbreviation || "" });
      teamInfo.get(name).slugs.add(slug);
    }
  }
  for (const k of j.keyEvents || []) {
    if ((k.type?.text || "") === "Own Goal" && !ownGoalSample) {
      ownGoalSample = JSON.stringify({ type: k.type, team: k.team, clock: k.clock, participants: k.participants, text: k.text });
    }
  }
  for (const r of j.rosters || []) {
    const tName = r.team?.displayName || teamById[r.team?.id];
    if (!tName) continue;
    if (!teamStarters.has(tName)) teamStarters.set(tName, new Map());
    const m = teamStarters.get(tName);
    for (const p of r.roster || []) {
      if (!p.starter) continue;
      const name = p.athlete?.displayName || p.athlete?.name;
      const pos = typeof p.position === "string" ? p.position : (p.position?.abbreviation || p.position?.name || "?");
      if (name) {
        if (!positionExample) positionExample = JSON.stringify(p.position);
        // لا نضيف اللاعب إلا إذا كنا لم نأخذ لهذا الفريق أكثر من 32 أساسياً ليكون متوسطه ~11 لاعباً في مباراته الأولى، ونفضّل بداية roster الأولى
        if (!m.has(name) && m.size < 26) m.set(name, pos);
      }
    }
  }
});

const out = [];
out.push(`عدد الفرق التي وجدنا لها أساسيين: ${teamStarters.size} | position JSON مثال: ${positionExample}`);
out.push(`Own Goal sample: ${ownGoalSample || "لم يوجد Own Goal في هذه المباريات (لن نخمنه بل نعالجه بحذر من النص)"}`);
out.push("");

for (const [slug, label] of LEAGUES) {
  out.push(`\n================ ${label} (${slug}) ================`);
  const teams = [...teamInfo.entries()].filter(([, info]) => info.slugs.has(slug)).map(([n]) => n).sort();
  for (const t of teams) {
    const m = teamStarters.get(t);
    const players = m ? [...m.entries()].map(([pn, pos]) => `${pn} [${pos}]`) : [];
    out.push(`${t} (${teamInfo.get(t).abbr}): ${players.join(", ")}`);
  }
}

fs.writeFileSync("probe-report.txt", out.join("\n"), "utf8");
console.log("DONE", teamStarters.size);
