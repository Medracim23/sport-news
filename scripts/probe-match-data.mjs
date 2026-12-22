#!/usr/bin/env node
/**
 * فحص استطلاعي 3 (قراءة فقط، متوازٍ، ومع AbortController + clearTimeout كي لا يخرج Node بصمت).
 */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function note(title, msg) {
  const clean = String(msg).replace(/[\r\n]+/g, " ⏎ ").slice(0, 3500);
  console.log(`::notice title=${title}::${clean}`);
}

async function fetchTextSafe(url, ms = 12000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json,text/html,*/*;q=0.8", "Accept-Language": "ar,en;q=0.8" },
      redirect: "follow",
      signal: ac.signal,
    });
    const text = await r.text();
    clearTimeout(timer);
    return { ok: r.ok, status: r.status, text };
  } catch (e) {
    clearTimeout(timer);
    return { ok: false, status: 0, text: e.message || String(e) };
  }
}

async function fetchJsonSafe(url, ms = 12000) {
  const r = await fetchTextSafe(url, ms);
  if (!r.ok) return { ok: false, status: r.status, data: null };
  try { return { ok: true, status: r.status, data: JSON.parse(r.text) }; } catch { return { ok: false, status: 0, data: null }; }
}

async function pool(items, size, worker) {
  const out = new Array(items.length);
  let idx = 0;
  async function run() {
    while (idx < items.length) {
      const cur = idx++;
      out[cur] = await worker(items[cur], cur);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, () => run()));
  return out;
}

// 1) نصائح صيغة dates في scoreboard
const s1 = await fetchJsonSafe("https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard?dates=20261222");
const s2 = await fetchJsonSafe("https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard?dates=20261221-20261222");
const s3 = await fetchJsonSafe("https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?limit=50");
note("صيغة dates المقبولة في ESPN", `dates=يوم واحد -> ${s1.status} (عدد=${s1.data?.events?.length ?? "-"}) | dates=نطاق بدون limit -> ${s2.status} (عدد=${s2.data?.events?.length ?? "-"}) | limit=50 فقط -> ${s3.status} (عدد=${s3.data?.events?.length ?? "-"})`);

// 2) نجمع مباريات 21 و22 و23 ديسمبر عبر dates=YYYYMMDD يوم بيوم
const LEAGUES = [
  ["eng.1", "الإنجليزي"], ["esp.1", "الإسباني"], ["ita.1", "الإيطالي"], ["ger.1", "الألماني"],
  ["fra.1", "الفرنسي"], ["uefa.champions", "أبطال أوروبا"], ["uefa.europa", "الدوري الأوروبي"], ["ksa.1", "روشن"], ["tur.1", "التركي"],
];
const dayUrls = [];
for (const [slug, label] of LEAGUES) {
  for (const day of ["20261221", "20261222", "20261223"]) {
    dayUrls.push({ slug, label, day, url: `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${day}` });
  }
}
const dayRes = await pool(dayUrls, 9, (u) => fetchJsonSafe(u.url, 12000));
const events = new Map();
const daySummaryLines = [];
dayUrls.forEach((u, i) => {
  const r = dayRes[i];
  const evs = r.data?.events || [];
  let pre = 0, inplay = 0, post = 0;
  for (const e of evs) {
    const st = e.status?.type?.state || "?";
    if (st === "pre") pre++; else if (st === "in") inplay++; else if (st === "post") post++;
    events.set(`${u.slug}:${e.id}`, { id: String(e.id), slug: u.slug, label: u.label, st, date: e.date, statusDesc: e.status?.type?.description, detail: e.status?.type?.shortDetail || e.status?.displayClock, home: e.competitions?.[0]?.competitors?.find((c) => c.homeAway === "home"), away: e.competitions?.[0]?.competitors?.find((c) => c.homeAway === "away") });
  }
  if (evs.length) daySummaryLines.push(`${u.slug} ${u.day}: المجموع=${evs.length} (لم تبدأ=${pre}, جارية=${inplay}, منتهية=${post})`);
});
note("ملخص مباريات 21 و22 و23 ديسمبر حسب البطولة", daySummaryLines.join("\n"));

const preEvents = [...events.values()].filter((e) => e.st === "pre").sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
const activeEvents = [...events.values()].filter((e) => e.st === "in" || e.st === "post");
note("أقرب 15 مباراة لم تبدأ (pre)", preEvents.slice(0, 15).map((e) => `${e.label} | ${e.date} | ${e.home?.team?.displayName} vs ${e.away?.team?.displayName} (${e.statusDesc})`).join("\n"));

// 3) نجلب summary لـ12 مباراة من pre و20 من in/post بالتوازي
const targetForSummary = [...preEvents.slice(0, 12), ...activeEvents.slice(0, 20)];
const summaries = await pool(targetForSummary, 8, (e) => fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/soccer/${e.slug}/summary?event=${e.id}`, 12000));

let foundLineupDetail = false;
const preLineupsReport = [];
const keyEventObjSamples = {};
const offsideOrVarSamples = [];

targetForSummary.forEach((ev, i) => {
  const r = summaries[i];
  if (!r.ok || !r.data) return;
  const j = r.data;

  if (ev.st === "pre") {
    const comp = j.header?.competitions?.[0];
    const cLineups = (comp?.competitors || []).map((c) => `${c.team?.abbreviation}:lineups=${Array.isArray(c.lineups) ? c.lineups.length : "غير موجود"}`).join(", ");
    const rosters = (j.rosters || []).map((rr) => `${rr.team?.abbreviation}:روستر=${(rr.roster || []).length},starters=${(rr.roster || []).filter((x) => x.starter).length}`).join(", ");
    const bxp = (j.boxscore?.players || []).map((bp) => {
      const stats = (bp.statistics || []).map((st) => `${st.name || st.label || "?"}(${(st.athletes || []).length}لاعب)`).join("+");
      const lns = Array.isArray(bp.lineups) ? `lineupsArr=${bp.lineups.length}` : "";
      return `${bp.team?.abbreviation}: [${lns}] stats=[${stats}]`;
    }).join(" | ");
    preLineupsReport.push(`${ev.label} ${ev.home?.team?.displayName} vs ${ev.away?.team?.displayName} (${ev.date}): compLineups=${cLineups} | rosters=${rosters || "لا rosters"} | boxscore.players=${bxp || "لا boxscore.players"}`);
    // عينة أول تشكيلة حقيقية قبل البداية
    const bp0 = (j.boxscore?.players || [])[0];
    if (!foundLineupDetail && bp0 && ((bp0.lineups || []).length || (bp0.statistics || []).some((s) => (s.athletes || []).length))) {
      foundLineupDetail = true;
      note("عينة مكان التشكيلة الحقيقية في pre", `bp0 keys=${Object.keys(bp0).join(",")} | formation=${bp0.formation || bp0.form || "؟"} | structure lineups[0]=${JSON.stringify((bp0.lineups || [])[0] || (bp0.statistics?.[0]?.athletes?.[0] || {})).slice(0, 700)}`);
    }
  }

  for (const k of j.keyEvents || []) {
    const t = k.type?.text || "?";
    if (!keyEventObjSamples[t]) {
      keyEventObjSamples[t] = JSON.stringify({ clock: k.clock, type: k.type, text: (k.text || "").slice(0, 150), team: k.team, participants: k.participants, athletesInvolved: k.athletesInvolved, otherKeys: Object.keys(k) }).slice(0, 650);
    }
    const blob = `${t} ${k.text || ""}`;
    if (/offside|disallow|var/i.test(blob) && offsideOrVarSamples.length < 10) {
      offsideOrVarSamples.push(`[${ev.label}] type="${t}" min=${k.clock?.displayValue} text=${(k.text || "").slice(0, 220)}`);
    }
  }
});

note("أماكن التشكيلة الرسمية قبل الانطلاق (pre)", preLineupsReport.length ? preLineupsReport.slice(0, 8).join("\n") : "لم يُوجد pre في summary خلال هذه المباريات");
note("هيكل كائنات keyEvents (كيف نقرأ المسجل والدقيقة والفريق والمساعدة؟)", Object.entries(keyEventObjSamples).slice(0, 10).map(([t, s]) => `${t} => ${s}`).join("\n"));
note("أمثلة التسلل وVAR والأهداف الملغية في keyEvents", offsideOrVarSamples.length ? offsideOrVarSamples.join("\n") : "لا يوجد في keyEvents لهذه الـ20 مباراة — نختبر commentary أيضاً");

if (!offsideOrVarSamples.length) {
  const commSamples = [];
  for (let i = 0; i < targetForSummary.length && commSamples.length < 8; i++) {
    const j = summaries[i]?.data;
    if (!j) continue;
    for (const c of j.commentary || []) {
      if (/offside|disallow|VAR/i.test(String(c.text || "") + " " + (c.type?.text || ""))) {
        commSamples.push(`type="${c.type?.text}" time=${c.time?.displayValue || c.clock?.displayValue} text=${(c.text || "").slice(0, 170)} keys=${Object.keys(c).join(",")}`);
        if (commSamples.length >= 8) break;
      }
    }
  }
  note("أمثلة التسلل وVAR في commentary", commSamples.length ? commSamples.join("\n") : "لا شيء في commentary أيضاً");
}

// 4) فقرات <article> ومحددات المتن لكل موقع كرة عالمية بالعربية (نتأكد من عدم تسريب أخبار أوكرانيا الجانبية)
function dec(s) {
  return String(s || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'").replace(/&rsquo;/g, "’").replace(/&laquo;/g, "«").replace(/&raquo;/g, "»")
    .replace(/&hellip;/g, "…").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/\s+/g, " ").trim();
}

const rssList = [
  ["كووورة", "https://feeds.footballco.com/kooora/feed/6p5bsxot7te8yick"],
  ["سكاي نيوز", "https://www.skynewsarabia.com/web/rss/sport.xml"],
  ["RT", "https://arabic.rt.com/rss/sport/"],
  ["فرانس24", "https://www.france24.com/ar/sport/rss"],
];
const rssRes = await pool(rssList, 4, (s) => fetchTextSafe(s[1]));
const firstLinks = [];
rssRes.forEach((r, i) => {
  const blocks = r.text.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
  const block = blocks.find((b) => !/فيديو|<title>.*[أوكرانيا غزة]/i.test(b)) || blocks[0];
  const linkM = block?.match(/<link>([\s\S]*?)<\/link>/);
  const link = (linkM ? linkM[1] : "").replace("<![CDATA[", "").replace("]]>", "").trim();
  firstLinks.push({ name: rssList[i][0], link, title: dec((block?.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "").replace("<![CDATA[", "").replace("]]>", "")) });
});
const pages = await pool(firstLinks, 4, (x) => fetchTextSafe(x.link, 15000));
firstLinks.forEach((x, i) => {
  const pg = pages[i];
  if (!pg.ok) { note(`مقال ${x.name}`, `HTTP ${pg.status}`); return; }
  const html = pg.text;
  // استخرج <article> كاملاً (غير متداخل عموماً)
  const artBlocks = html.match(/<article\b[^>]*>[\s\S]*?<\/article>/gi) || [];
  const artParas = artBlocks.flatMap((ab) => {
    const ps = ab.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || [];
    return ps.map((p) => dec(p)).filter((p) => p.length >= 40);
  });
  note(`فقرات داخل <article> في ${x.name}`, `العنوان: ${x.title.slice(0, 70)} | عدد article=${artBlocks.length} | عدد فقراته=${artParas.length} | مجموع حروفها=${artParas.join(" ").length} | النص: ${artParas.slice(0, 8).join(" // ").slice(0, 2100)}`);
});
