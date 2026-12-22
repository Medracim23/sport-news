#!/usr/bin/env node
/** فحص استطلاعي 5 — يكتب تقريره في ملف نصي ليتم قراءته من الفرع مباشرة بلا سقف 10 إشعارات. */
import fs from "node:fs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const lines = [];
function add(title, body) {
  lines.push(`\n### ${title}\n${body}`);
}
async function fetchTextSafe(url, ms = 10000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*", "Accept-Language": "ar,en;q=0.8" }, redirect: "follow", signal: ac.signal });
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

const nowMs = Date.now();
add("الساعة الآن على Runner", new Date(nowMs).toISOString());

// 1) البحث عن مباريات pre خلال الساعات الـ24 القادمة في بطولات متنوعة (لمعرفة حقل التشكيلة الرسمية المعلنة قبل البداية)
const EXTRA = [
  "eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "ksa.1", "tur.1", "uefa.champions", "uefa.europa",
  "ned.1", "por.1", "bel.1", "egy.1", "mar.1", "afc.champions", "caf.champions", "conmebol.libertadores",
  "mex.1", "arg.1", "bra.1", "usa.1", "fifa.world", "uefa.europa.conf", "eng.league_cup", "esp.copa_del_rey", "ita.coppa_italia",
];
const boards = await pool(EXTRA, 10, (s) => getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${s}/scoreboard?dates=20261222`));
const preCandidates = [];
boards.forEach((b, i) => {
  for (const e of b?.events || []) {
    const dt = Date.parse(e.date);
    if (e.status?.type?.state === "pre") {
      preCandidates.push({ slug: EXTRA[i], id: String(e.id), date: e.date, diffMin: Math.round((dt - nowMs) / 60000), label: `${e.competitions?.[0]?.competitors?.find((c) => c.homeAway === "home")?.team?.displayName} × ${e.competitions?.[0]?.competitors?.find((c) => c.homeAway === "away")?.team?.displayName}` });
    }
  }
});
preCandidates.sort((a, b) => a.diffMin - b.diffMin);
add("مباريات pre في 22 ديسمبر في كل البطولات المجرّبة (وقتها بالدقائق من الآن)", preCandidates.length ? preCandidates.slice(0, 30).map((p) => `${p.slug} | بعد ${p.diffMin} دقيقة | ${p.date} | ${p.label}`).join("\n") : "لا يوجد pre في 22 ديسمبر لهذه البطولات");

// نجرب أيضاً scoreboard بدون dates لبطولات قد تكون في منتصف موسم مختلف (لتجد أقرب pre خلال 72 ساعة)
const boards2 = await pool(EXTRA.slice(9), 8, (s) => getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${s}/scoreboard`));
const preNear = [];
boards2.forEach((b, i) => {
  for (const e of b?.events || []) {
    const dt = Date.parse(e.date);
    const diffMin = Math.round((dt - nowMs) / 60000);
    if (e.status?.type?.state === "pre" && diffMin > -60 && diffMin < 60 * 96) {
      preNear.push({ slug: EXTRA.slice(9)[i], id: String(e.id), date: e.date, diffMin, label: `${e.competitions?.[0]?.competitors?.find((c) => c.homeAway === "home")?.team?.displayName} × ${e.competitions?.[0]?.competitors?.find((c) => c.homeAway === "away")?.team?.displayName}` });
    }
  }
});
preNear.sort((a, b) => a.diffMin - b.diffMin);
add("أقرب مباريات pre في 96 ساعة القادمة من كافة scoreboard العامة", preNear.length ? preNear.slice(0, 20).map((p) => `${p.slug} | بعد ${p.diffMin} د | ${p.date} | ${p.label}`).join("\n") : "لا شيء");

const closePre = preCandidates.filter((p) => p.diffMin <= 1440).slice(0, 6).concat(preNear.slice(0, 4));
const closeSums = await pool(closePre, 6, (p) => getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${p.slug}/summary?event=${p.id}`));
closePre.forEach((p, i) => {
  const j = closeSums[i];
  if (!j) return;
  const rInfo = (j.rosters || []).map((r) => {
    const rr = r.roster || [];
    const st = rr.filter((x) => x.starter);
    const posSample = rr[0]?.position;
    return `${r.team?.displayName}: roster.length=${rr.length} starters=${st.length} posType=${typeof posSample} posVal=${JSON.stringify(posSample)} sampleStarters=${st.slice(0, 3).map((x) => x.athlete?.displayName + "(" + (typeof x.position === "string" ? x.position : x.position?.abbreviation) + ")").join(",")}`;
  });
  const bxPlayers = (j.boxscore?.players || []).map((bp) => `${bp.team?.abbreviation}: lineups=${Array.isArray(bp.lineups) ? bp.lineups.length : "no"} stats=${(bp.statistics || []).map((s) => s.name || s.label + "(" + (s.athletes || []).length + ")").join("+")}`).join(" || ");
  add(`تشكيلة قبل البداية (${p.slug} بعد ${p.diffMin} د: ${p.label})`, `${rInfo.join("\n")}\nboxscore.players: ${bxPlayers || "لا يوجد"}\nkeys في summary: ${Object.keys(j).join(",")}`);
});

// 2) أحداث التسلل الملغى والأهداف الملغية وقرارات VAR من keyEvents و commentary في مباريات كثيرة من 20 و21 ديسمبر
const daysToScan = ["20261220", "20261221"];
const LEAGUES = ["eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "uefa.champions", "uefa.europa", "ksa.1", "tur.1"];
const scanJobs = [];
for (const l of LEAGUES) for (const d of daysToScan) scanJobs.push({ l, d });
const scanBoards = await pool(scanJobs, 9, (x) => getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${x.l}/scoreboard?dates=${x.d}`));
const evIds = [];
scanBoards.forEach((b, i) => {
  for (const e of b?.events || []) evIds.push({ slug: scanJobs[i].l, id: String(e.id) });
});
const uniqEvIds = [...new Map(evIds.map((x) => [x.slug + ":" + x.id, x])).values()];
const sums = await pool(uniqEvIds, 10, (x) => getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${x.slug}/summary?event=${x.id}`));

let commKeysSample = "";
const offsideShort = [];
const disallowComm = [];
const keTypes = new Set();
const disallowKE = [];
sums.forEach((j, idx) => {
  if (!j) return;
  for (const c of (j.commentary || []).slice(0, 1)) {
    if (!commKeysSample) commKeysSample = JSON.stringify({ keys: Object.keys(c), time: c.time, clock: c.clock, displayClock: c.displayClock, period: c.period, id: c.id, type: c.type, text: c.text });
  }
  for (const c of j.commentary || []) {
    const t = String(c.text || "");
    if (/^Offside,/i.test(t) && offsideShort.length < 3) offsideShort.push(`time=${c.time?.displayValue || c.clock?.displayValue} id=${c.id} text=${t}`);
    if (/disallow|ruled out|no goal|overturned/i.test(t) && disallowComm.length < 12) disallowComm.push(`${uniqEvIds[idx].slug} time=${c.time?.displayValue || c.clock?.displayValue} text=${t.slice(0, 240)}`);
  }
  for (const k of j.keyEvents || []) {
    const kt = k.type?.text || "?";
    keTypes.add(kt);
    if (!/^Goal( - Header)?$/i.test(kt) || /disallow/i.test(kt + " " + k.text)) {
      if (/disallow|offside|VAR|penalty|handball|no goal|overturn/i.test(`${kt} ${k.text || ""}`) && disallowKE.length < 14) {
        disallowKE.push(`${uniqEvIds[idx].slug} type="${kt}" (${k.type?.type}) id=${k.id} min=${k.clock?.displayValue} scoringPlay=${k.scoringPlay} text=${(k.text || "").slice(0, 200)}`);
      }
    }
  }
});
add("جميع أنواع keyEvents الموجودة عبر عدة مباريات (" + keTypes.size + " نوعاً)", [...keTypes].join(" | "));
add("هيكل كائن commentary[0]", commKeysSample);
add("مثال حالات التسلل من commentary (مع id والحقل الزمني)", offsideShort.join("\n"));
add("الأهداف الملغية وقرارات VAR في commentary", disallowComm.length ? disallowComm.join("\n") : "لا يوجد نص disallow في هذه المباريات");
add("الأهداف الملغية وقرارات VAR في keyEvents", disallowKE.length ? disallowKE.join("\n") : "لا يوجد");

// 3) نص مقال RT النقي (بدون بطاقات القائمة الجانبية)
function dec(s) {
  return String(s || "").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, " ").replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, " ").replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'").replace(/&rsquo;/g, "’").replace(/&laquo;/g, "«").replace(/&raquo;/g, "»")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/\s+/g, " ").trim();
}
const rtXml = (await fetchTextSafe("https://arabic.rt.com/rss/sport/")).text;
const rtBlocks = (rtXml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || []).filter((b) => /كرة|دوري|مباراة|يلا|هدف|الهلال|النصر|مدريد|برشلونة|ليفربول/i.test(b)).slice(0, 2);
for (const b of rtBlocks) {
  const link = dec((b.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "");
  const title = dec((b.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").replace("<![CDATA[", "").replace("]]>", "");
  const descRaw = dec(((b.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || "").replace("<![CDATA[", "").replace("]]>", ""));
  const pg = await fetchTextSafe(link);
  const html = pg.text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");

  // الطريقة 1: من أول فقرة قريبة من ملخص RSS عبر مواقع وسم p في html
  const pList = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    pList.push({ start: m.index, end: m.index + m[0].length, text: dec(m[1]), raw: m[0] });
  }
  // نجد فقرة البداية التي تشترك في كلمات مع الملخص أو العنوان
  const tWords = new Set((title + " " + descRaw).replace(/[^\u0621-\u064Aa-zA-Z\s]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !/^(?:الدوري|مباراة|في|من|على|الى|عن|ضمن|بعد|قبل|بين|هذا|التي|الذي)$/.test(w)));
  const anchorIdx = pList.findIndex((p) => {
    if (p.text.length < 40) return false;
    let matches = 0;
    for (const w of tWords) if (p.text.includes(w)) matches++;
    return matches >= 2 || (descRaw.length > 40 && p.text.includes(descRaw.slice(0, 25)));
  });
  const chain = [];
  if (anchorIdx >= 0) {
    for (let i = anchorIdx; i < pList.length; i++) {
      const gap = pList[i].start - pList[i - 1].end;
      if (i > anchorIdx && (gap > 4000 || gap < 0)) break;
      const txt = pList[i].text;
      if (/اقرأ أيضا|شاهد أيضا|ناقش الموضوعات/i.test(txt)) continue;
      if (/أوكرانيا|زيلينسكي|الكونغرس|غزة|إسرائيل|ترامب|النووي/i.test(txt)) break;
      chain.push(txt);
    }
  }
  // الطريقة 2: مطابقة div article__text
  const divMatch = html.match(/class="[^"]*(?:article__text|js-mediator-article)[^"]*"[^>]*>([\s\S]{0,12000}?)<\/div>\s*<(?:div|section|aside)/i);
  add(`مقال RT كروي: ${title.slice(0, 65)}`, `HTTP=${pg.status} | desc RSS=${descRaw.slice(0, 150)}\nطريقة المرساة: anchorIdx=${anchorIdx} (إجمالي فقرات p=${pList.length}) عدد فقرات متسلسلة=${chain.length}\nالنص المستخرج بالمرساة:\n${chain.slice(0, 10).join("\n---\n").slice(0, 2200)}\n\nطريقة article__text (${divMatch ? "وُجدت" : "غير موجودة"}): ${divMatch ? (divMatch[1].match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || []).map(dec).filter(Boolean).slice(0, 6).join(" // ").slice(0, 1200) : "-"}`);
}

fs.writeFileSync("probe-report.txt", lines.join("\n"), "utf8");
console.log("DONE", lines.length);
