#!/usr/bin/env node
/**
 * فحص استطلاعي 2 (قراءة فقط — لا ينشر في تيليجرام ولا يُدمج في main).
 */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function note(title, msg) {
  const clean = String(msg).replace(/[\r\n]+/g, " ⏎ ").slice(0, 3100);
  console.log(`::notice title=${title}::${clean}`);
}

async function getJson(url) {
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json,*/*;q=0.8" },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return { ok: false, status: r.status, data: null };
    return { ok: true, status: r.status, data: await r.json() };
  } catch (e) {
    return { ok: false, status: 0, data: null, err: e.message };
  }
}

async function getHtml(url) {
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": UA, "Accept-Language": "ar-DZ,ar;q=0.9" },
      signal: AbortSignal.timeout(15000),
    });
    return { ok: r.ok, status: r.status, text: await r.text() };
  } catch (e) {
    return { ok: false, status: 0, text: "" };
  }
}

// 1) قائمة الفرق الفعلية في الدوريات والبطولات (للقاموس العربي 100%)
const LEAGUES = [
  ["eng.1", "الإنجليزي"],
  ["esp.1", "الإسباني"],
  ["ita.1", "الإيطالي"],
  ["ger.1", "الألماني"],
  ["fra.1", "الفرنسي"],
  ["uefa.champions", "أبطال أوروبا"],
  ["uefa.europa", "الأوروبي"],
  ["ksa.1", "روشن السعودي"],
  ["tur.1", "التركي"],
];
const allTeams = new Map();
for (const [slug, label] of LEAGUES) {
  const r = await getJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams?limit=60`);
  if (!r.ok) { note(`teams ${slug}`, `فشل HTTP ${r.status}`); continue; }
  const sports = r.data?.sports || [];
  const teams = sports[0]?.leagues?.[0]?.teams || r.data?.teams || [];
  const names = [];
  for (const t of teams) {
    const team = t.team || t;
    allTeams.set(`${slug}:${team.id}`, { slug, id: team.id, name: team.displayName, short: team.shortDisplayName, abbr: team.abbreviation });
    names.push(`${team.displayName}${team.shortDisplayName && team.shortDisplayName !== team.displayName ? ` (${team.shortDisplayName})` : ""}`);
  }
  note(`فرق ${label} (${slug}) — العدد ${names.length}`, names.join(" | "));
}

// 2) مباريات اليوم والغد (22 و23 ديسمبر 2026) — هل توجد مباريات pre وتشكيلات؟
const dateRange = "20261221-20261223";
let preWithLineups = null;
let preAny = null;
let postOrInList = [];
const foundSlugs = [];
for (const [slug, label] of LEAGUES) {
  const r = await getJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${dateRange}&limit=100`);
  if (!r.ok) { note(`scoreboard ${slug}`, `HTTP ${r.status}`); continue; }
  const evs = r.data?.events || [];
  const states = {};
  for (const e of evs) {
    const st = e.status?.type?.state || "?";
    states[st] = (states[st] || 0) + 1;
    if (st === "pre" && !preAny) preAny = { id: e.id, slug, label, date: e.date };
    if ((st === "post" || st === "in")) postOrInList.push({ id: e.id, slug, state: st, date: e.date, statusDesc: e.status?.type?.description });
  }
  const sampleEv = evs[0];
  foundSlugs.push(`${slug}(${dateRange}): ${evs.length} ${JSON.stringify(states)} أولها: ${sampleEv ? `${sampleEv.date} ${sampleEv.competitions?.[0]?.competitors?.map((c) => c.team?.displayName).join(" vs ")}` : "لا شيء"}`);
}
note("مباريات 21–23 ديسمبر عبر dates param", foundSlugs.join("\n"));

// فحص summary لمباراة pre (لم تبدأ بعد) — أين تكون التشكيلات وما حالة starter قبل المباراة؟
for (const [slug, label] of LEAGUES) {
  const r = await getJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=20261222-20261223&limit=100`);
  if (!r.ok) continue;
  const preList = (r.data?.events || []).filter((e) => e.status?.type?.state === "pre");
  for (const ev of preList.slice(0, 3)) {
    const sum = await getJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${ev.id}`);
    if (!sum.ok) continue;
    const j = sum.data;
    const rostLen = (j.rosters || []).map((r0) => `${r0.team?.abbreviation}:${(r0.roster || []).length}(starters=${(r0.roster || []).filter((x) => x.starter).length})`);
    const compLineups = j.header?.competitions?.[0]?.competitors?.map((c) => `${c.team?.abbreviation}:lineups=${Array.isArray(c.lineups) ? c.lineups.length : 0}`) || [];
    const bxp = j.boxscore?.players || [];
    const bxpLineups = bxp.map((b) => `${b.team?.abbreviation}:bxPlayersLineups=${Array.isArray(b.lineups) ? b.lineups.length : 0} stats=${(b.statistics || []).length}`).join(" | ");
    note(`تشكيلة pre (${label} ${ev.id})`, `${ev.competitions?.[0]?.competitors?.map((c) => c.team?.displayName).join(" vs ")} — ${new Date(ev.date).toISOString()} | rosters=${rostLen.join(", ")} | headerLineups=${compLineups.join(",")} | boxscore.players=${bxpLineups} | keys rosters[0]=${Object.keys(j.rosters?.[0] || {}).join(",")} | sample player keys=${Object.keys(j.rosters?.[0]?.roster?.[0] || {}).join(",")} | position val=${JSON.stringify(j.rosters?.[0]?.roster?.[0]?.position)}`);
    if (!preWithLineups && (rostLen.some((x) => !x.includes("0(starters=0)")) || bxp.length > 0)) {
      preWithLineups = ev.id;
    }
  }
}

// 3) البحث عن أحداث VAR / التسلل / الهدف الملغي في keyEvents و commentary من مباريات أُلعبت
const typeCounter = {};
const offsideSamples = [];
for (const p of postOrInList.slice(0, 18)) {
  const sum = await getJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${p.slug}/summary?event=${p.id}`);
  if (!sum.ok) continue;
  for (const k of sum.data.keyEvents || []) {
    const kt = k.type?.text || k.type?.name || "?";
    typeCounter[kt] = (typeCounter[kt] || 0) + 1;
    const blob = `${kt} ${k.text || ""} ${k.shortText || ""}`;
    if (/disallow|offside|var|taken away/i.test(blob) && offsideSamples.length < 6) {
      offsideSamples.push(`KE[${p.slug} ${p.id}]: type="${kt}" clock=${k.clock?.displayValue} text=${k.text || k.shortText} (all keys: ${Object.keys(k).join(",")})`);
    }
  }
  for (const c of (sum.data.commentary || []).slice(0, 250)) {
    const blob = `${c.type?.text || ""} ${c.text || ""}`;
    if (/offside|disallow/i.test(blob) && !/Goal disallowed.*offside/i.test(c.text || "") ? false : /offside|disallow/i.test(blob)) {
      if (offsideSamples.length < 12) offsideSamples.push(`COMM[${p.slug}]: type="${c.type?.text || c.type?.name}" clock=${c.time?.displayValue || c.clock?.displayValue} text=${(c.text || "").slice(0, 180)}`);
    }
  }
}
note("أنواع keyEvents عبر ~18 مباراة", JSON.stringify(typeCounter));
note("أمثلة التسلل وVAR والأهداف الملغية", offsideSamples.length ? offsideSamples.join("\n") : "لم يُوجد في هذه العينة — سنرى commentary");

// 4) استخراج الفقرات النقية من المقال نفسه لكل موقع (مع معرفة الوسم الأب وحجمه):
function decodeBasic(s) {
  return s
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&rsquo;/g, "’")
    .replace(/&laquo;/g, "«")
    .replace(/&raquo;/g, "»")
    .replace(/&hellip;/g, "…")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/\s+/g, " ")
    .trim();
}

// نفحص مواقع <article> و data-testid / class أحسن للمقال
for (const [site, rssUrl, domain] of [
  ["كووورة", "https://feeds.footballco.com/kooora/feed/6p5bsxot7te8yick", "kooora"],
  ["سكاي نيوز", "https://www.skynewsarabia.com/web/rss/sport.xml", "skynews"],
  ["RT", "https://arabic.rt.com/rss/sport/", "rt"],
  ["فرانس24", "https://www.france24.com/ar/sport/rss", "f24"],
]) {
  const rss = await getHtml(rssUrl);
  const items = rss.text.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
  // نختار أول مادة كروية لا فيديو ثانية
  for (const block of items.slice(0, 2)) {
    const linkM = block.match(/<link>([\s\S]*?)<\/link>/);
    const link = (linkM ? linkM[1] : "").replace("<![CDATA[", "").replace("]]>", "").trim();
    const page = await getHtml(link);
    if (!page.ok) { note(`محدد متن ${site}`, `HTTP ${page.status} لـ ${link.slice(0, 80)}`); continue; }
    const html = page.text;
    // نبحث عن وسوم <article ...> وحاويات بنص تفسيري (articleBody, article-content, story, detail, text_body)
    const arts = html.match(/<article\b[^>]*>/gi) || [];
    const pTags = [];
    const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
    let m;
    while ((m = pRe.exec(html)) !== null) {
      const plain = decodeBasic(m[2]);
      if (plain.length >= 55) pTags.push({ attrs: m[1].slice(0, 80), text: plain });
    }
    // فقرات داخل <article> فقط!
    let inArt = [];
    const artRe = /<article\b[^>]*>([\s\S]*?)<\/article>/gi;
    let am;
    while ((am = artRe.exec(html)) !== null) {
      const innerRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
      let im;
      while ((im = innerRe.exec(am[1])) !== null) {
        const plain = decodeBasic(im[1]);
        if (plain.length >= 40) inArt.push(plain);
      }
    }
    note(`بنية مقال ${site}`, `عنوان: ${decodeBasic(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "").slice(0, 70)} | عدد <article> tags=${arts.length} أولها=${(arts[0] || "").slice(0, 140)} | فقرات p داخل <article>=${inArt.length} وطولها=${inArt.join(" ").length} حرف | أول فقرات <article>: ${inArt.slice(0, 4).join(" // ").slice(0, 1000)} | أما خارج article فأطول فقرات p كلها: ${pTags.slice(0, 3).map((p) => p.text.slice(0, 90)).join(" ## ")}`);
  }
}
