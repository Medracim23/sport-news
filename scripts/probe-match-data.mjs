#!/usr/bin/env node
/** فحص استطلاعي 4 — قراءة فقط ومتزامن آمن. */
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
let seq = 0;
function note(title, msg) {
  seq++;
  const clean = String(msg).replace(/[\r\n]+/g, " ⏎ ").slice(0, 3600);
  console.log(`::notice title=${String(seq).padStart(2, "0")} - ${title}::${clean}`);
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

// 1) جدول المباريات القادمة من schedule أو scoreboard لأيام 22 ديسمبر إلى 5 يناير
const DAYS = ["20261222", "20261223", "20261224", "20261225", "20261226", "20261227", "20261228", "20261229", "20261230", "20270101", "20270102", "20270103"];
const LEAGUES = [["eng.1", "الإنجليزي"], ["esp.1", "الإسباني"], ["ita.1", "الإيطالي"], ["ger.1", "الألماني"], ["fra.1", "الفرنسي"], ["uefa.champions", "أبطال أوروبا"], ["ksa.1", "روشن السعودي"]];
const jobsList = [];
for (const [slug, label] of LEAGUES) {
  for (const d of DAYS) jobsList.push({ slug, label, d, url: `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${d}` });
}
const results = await pool(jobsList, 12, (x) => getJ(x.url));
const preMap = new Map();
let perDayBrief = [];
jobsList.forEach((x, i) => {
  const evs = results[i]?.events || [];
  if (evs.length) {
    perDayBrief.push(`${x.slug} ${x.d}: ${evs.length} مباراة`);
    for (const e of evs) {
      if (e.status?.type?.state === "pre") {
        const comp = e.competitions?.[0];
        preMap.set(`${x.slug}:${e.id}`, {
          id: String(e.id), slug: x.slug, label: x.label, date: e.date,
          home: comp?.competitors?.find((c) => c.homeAway === "home")?.team?.displayName,
          away: comp?.competitors?.find((c) => c.homeAway === "away")?.team?.displayName,
        });
      }
    }
  }
});
const pres = [...preMap.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
note("مباريات pre القادمة من 22 ديسمبر حتى 3 يناير", `${pres.length} مباراة قادمة — أوائلها: ${pres.slice(0, 12).map((p) => `${p.label} ${p.date.slice(0, 16)}: ${p.home} × ${p.away}`).join(" | ")}`);

// 2) نفحص summary لأقرب 6 مباريات pre (سنرى هل rosters فيها starters، وهل formation في header أو boxscore)
const preSummaries = await pool(pres.slice(0, 8), 6, (p) => getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${p.slug}/summary?event=${p.id}`));
preSummaries.forEach((j, idx) => {
  const p = pres[idx];
  if (!j) { note("pre summary غائب", `${p.home} vs ${p.away}`); return; }
  const rostInfo = (j.rosters || []).map((rr) => {
    const arr = rr.roster || [];
    const st = arr.filter((x) => x.starter);
    const posExample = arr[0]?.position ? JSON.stringify(arr[0].position).slice(0, 90) : "?";
    return `${rr.team?.displayName}: مجموع=${arr.length} أساسي=${st.length} (أسماء الأساسيين أول 3: ${st.slice(0, 3).map((x) => x.athlete?.displayName).join(", ")})`;
  });
  note("شكل rosters قبل المباراة", `${p.label}: ${p.home} vs ${p.away} | التشكيلة: ${rostInfo.join(" || ")} | rosters[0] keys=${Object.keys(j.rosters?.[0] || {}).join(",")} | formation في rosters؟ ${j.rosters?.[0]?.formation || "لا"} | gameInfo venue=${j.gameInfo?.venue?.fullName || "؟"}`);
});

// 3) التسلل الفعلي وحالات الهدف الملغي في commentary
// نجلب مباريات يوم 20 ديسمبر من الدوريات الخمسة والسعودي لأن فيها مباريات كثيرة منتهية
const prevJobs = [];
for (const [slug, label] of LEAGUES) prevJobs.push(getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=20261220`));
const prevBoards = await Promise.all(prevJobs);
const prevEvIds = [];
prevBoards.forEach((b, i) => {
  for (const e of (b?.events || []).slice(0, 8)) prevEvIds.push({ slug: LEAGUES[i][0], label: LEAGUES[i][1], id: String(e.id) });
});
const prevSums = await pool(prevEvIds, 10, (e) => getJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${e.slug}/summary?event=${e.id}`));
const offsideTexts = [];
const disallowTexts = [];
prevSums.forEach((j, idx) => {
  if (!j) return;
  for (const c of j.commentary || []) {
    const t = String(c.text || "");
    const tp = c.type?.text || "";
    if (/offside/i.test(t + " " + tp) && offsideTexts.length < 6) {
      offsideTexts.push(`time=${c.time?.displayValue || c.clock?.displayValue} type="${tp}" text="${t.slice(0, 200)}" hasPlayers=${JSON.stringify(c.participants || c.athletesInvolved || null)?.slice(0, 180)}`);
    }
    if (/disallow|taken away|cancelled|no goal/i.test(t) && disallowTexts.length < 8) {
      disallowTexts.push(`time=${c.time?.displayValue || c.clock?.displayValue} type="${tp}" text="${t.slice(0, 200)}"`);
    }
  }
  // وفي keyEvents نبحث عن red card من نوع مختلف عن second yellow أو penalty
  for (const k of j.keyEvents || []) {
    if (/penalty/i.test(k.type?.text || "") && disallowTexts.length < 12) {
      disallowTexts.push(`KEY pen: type="${k.type?.text}" min=${k.clock?.displayValue} text=${(k.text || "").slice(0, 150)}`);
    }
  }
});
note("أمثلة حالات التسلل الفعلية في commentary", offsideTexts.join("\n") || "لا وجود");
note("أمثلة الأهداف الملغية/تأثير التسلل في commentary", disallowTexts.join("\n") || "لا وجود");

// 4) متن RT الحقيقي باستخراج أطول حاوية فقرات متناسقة مع عنوان المقال
function dec(s) {
  return String(s || "").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'")
    .replace(/&rsquo;/g, "’").replace(/&laquo;/g, "«").replace(/&raquo;/g, "»").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/\s+/g, " ").trim();
}
const rtXml = (await fetchTextSafe("https://arabic.rt.com/rss/sport/")).text;
const rtBlocks = (rtXml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || []).slice(0, 2);
for (const b of rtBlocks) {
  const link = dec((b.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "");
  const title = dec((b.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").replace("<![CDATA[", "").replace("]]>", "");
  const pg = await fetchTextSafe(link);
  const html = pg.text;
  // نبحث في كل <div ...>...</div>؟ الأفضل نبحث عن الحاوية التي فيها class فيها article__text أو text js-mediator-article
  const mClass = html.match(/<div[^>]*class="[^"]*(?:article__text|article-text|article_body|article-body|story__text)[^"]*"[^>]*>([\s\S]{200,20000})/i);
  // نأخذ من بداية class حتى قبل آخر جزء كبير أو نقطع الفقرات p في أول 6000 حرف من بدايتها
  let paras = [];
  if (mClass) {
    const chunk = mClass[1].slice(0, 9000);
    paras = (chunk.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || []).map((p) => dec(p)).filter((p) => p.length >= 50 && !/اقرأ أيضا|شاهد أيضا/.test(p));
  }
  // بديل: استخرج كل <p> ولكن اجتز فقط الفقرات التي تشبه جملاً ممتدة (تحتوي نقطة أو واو عاطف ولا تبدأ بكلمات سياسية) وتأتي بعد عنوان h1
  const h1Pos = html.indexOf("<h1");
  const afterH1 = h1Pos >= 0 ? html.slice(h1Pos) : html;
  const allPsAfterH1 = (afterH1.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || []).map((p) => dec(p)).filter((p) => p.length >= 60);
  note(`RT متن المقال: ${title.slice(0, 50)}`, `HTTP=${pg.status} | class-match موجود=${Boolean(mClass)} وفقراته=${paras.length} | h1Pos=${h1Pos} وكل فقرات p بعد h1 عددها=${allPsAfterH1.length} | نص class match: ${paras.slice(0, 6).join(" // ").slice(0, 1600)} | || بعد h1: ${allPsAfterH1.slice(0, 5).join(" // ").slice(0, 1100)}`);
}
