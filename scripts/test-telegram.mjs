#!/usr/bin/env node
/**
 * اختبارات شاملة (بدون أي إنترنت خارجي أو حزم خارجية) لنظام النشر في تيليجرام.
 * التشغيل: node scripts/test-telegram.mjs
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  parseFrontmatter,
  loadSiteArticles,
  parseRssFeed,
  classifyFootballItem,
  titlesSimilar,
  cleanSummary,
  composeNewsPost,
  composeTipPost,
  composeArticlePost,
  DEFAULT_CHAT_ID,
} from "./lib/telegram-common.mjs";

import {
  runAutopost,
  defaultState,
  getEligibleArticles,
  getEligibleNews,
  pickTip,
  loadTips,
  preferredOrderForHour,
} from "./telegram-autopost.mjs";

import { parseNotifyArgs } from "./telegram-notify.mjs";

let passed = 0;
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`✅ نجح: ${name}`);
    })
    .catch((err) => {
      console.error(`❌ فشل الاختبار: ${name}`);
      console.error(err);
      process.exitCode = 1;
      throw err;
    });
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tg-autopost-tests-"));

await test("تحليل Frontmatter للبيانات النصية والبووليان والمصفوفات", () => {
  const { data, body } = parseFrontmatter(`---\ntitle: "مقال تجريبي لاختبار \\"الجزائر\\""\ndraft: false\nevergreen: true\ntags: ["أخبار", "الرابطة الأولى"]\n---\nفقرة أولى هنا.`);
  assert.equal(data.title, 'مقال تجريبي لاختبار "الجزائر"');
  assert.equal(data.draft, false);
  assert.equal(data.evergreen, true);
  assert.deepEqual(data.tags, ["أخبار", "الرابطة الأولى"]);
  assert.ok(body.includes("فقرة أولى هنا."));
});

await test("المقالات الـ18 موجودة وصالحة للبناء والروابط وصورها موجودة", () => {
  const articles = loadSiteArticles();
  assert.equal(articles.length, 18, `المتوقع 18 مقالاً ووجدنا ${articles.length}`);
  const evergreen = articles.filter((a) => a.evergreen && !a.draft);
  assert.equal(evergreen.length, 11, "يجب أن يكون هناك 11 مقالاً دائماً صالحين للمشاركة الدورية");
  for (const a of articles) {
    assert.ok(a.title && a.title.length > 5, `عنوان مفقود في ${a.slug}`);
    assert.ok(fs.existsSync(path.join(process.cwd(), "public", a.image)), `صورة غير موجودة لـ ${a.slug}: ${a.image}`);
  }
});

await test("مكتبة النصائح: 48 بطاقة فريدة وروابط مقالاتها وأغلفتها حقيقية وموجودة", () => {
  const tips = loadTips();
  assert.equal(tips.length, 48);
  const ids = new Set(tips.map((t) => t.id));
  assert.equal(ids.size, 48, "لا توجد معرفات متكررة");
  const evergreenSlugs = new Set(loadSiteArticles().filter((a) => a.evergreen).map((a) => a.slug));
  for (const t of tips) {
    assert.ok(evergreenSlugs.has(t.articleSlug), `النصيحة ${t.id} مرتبطة بمقال غير دائم: ${t.articleSlug}`);
    assert.ok(fs.existsSync(path.join(process.cwd(), "public", t.image)), `صورة النصيحة ${t.id} غير موجودة: ${t.image}`);
  }
});

await test("إعداد Run workflow الافتراضي وترتيب الأنواع حسب ساعة الجزائر", () => {
  assert.deepEqual(preferredOrderForHour(9), ["news", "article", "tip"]); // 9 صباحاً
  assert.deepEqual(preferredOrderForHour(17), ["tip", "news", "article"]); // 17 عصراً
  assert.deepEqual(preferredOrderForHour(21), ["article", "news", "tip"]); // 21 مساءً
  const args = parseNotifyArgs(["--max=1", "a.md", "b.md"]);
  assert.equal(args.max, 1);
  assert.deepEqual(args.files, ["a.md", "b.md"]);
});

/* ── تجهيز تغذيات XML اصطناعية بأحدث بيانات وتواريخ الآن ── */

const NOW = Date.parse("2026-12-22T10:00:00+01:00"); // الثلاثاء 22 ديسمبر 2026 الساعة 10:00 بتوقيت الجزائر (يُنشئ الاختبار تلقائياً وفق هذا الزمن الثابت)
const pub = (offsetMs) => new Date(NOW + offsetMs).toUTCString();

const franceXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>فرانس24 - رياضة</title>
    <link>https://www.france24.com/ar/</link>
    <item>
      <title><![CDATA[دوري أبطال أفريقيا: المولودية تسقط الإفريقي وتواصل مشوارها القاري]]></title>
      <link>https://www.france24.com/ar/sport/20261222-test-mca-cafcl?utm_source=rss&amp;utm_medium=link</link>
      <guid>guid-1</guid>
      <pubDate>${pub(-2 * 3600 * 1000)}</pubDate>
      <category>رياضة</category>
      <description><![CDATA[<p>حققت مولودية الجزائر فوزاً مهماً خارج قواعدها على مضيفها الإفريقي التونسي بهدف نظيف.</p><p>ويُعد هذا الانتصار مهماً في حسابات التأهل لدور المجموعات القاري لعشاق الفريق الجزائري.</p>]]></description>
      <media:content type="image/jpeg" url="https://s.france24.com/media/display/mca-test.jpg" />
    </item>
    <item>
      <title>بطولة أوروبا لكرة اليد: المنتخب الفرنسي للسيدات يتوج بطلا للمرة الثانية بعد فوزه على ألمانيا</title>
      <link>https://www.france24.com/ar/sport/20261221-handball</link>
      <guid>guid-hb</guid>
      <pubDate>${pub(-3 * 3600 * 1000)}</pubDate>
      <description><![CDATA[أحرز المنتخب الفرنسي لكرة اليد للسيدات لقبه الأوروبي الثاني إثر فوزه العريض في المباراة النهائية على ألمانيا.]]></description>
    </item>
    <item>
      <title>دوري أبطال أفريقيا: وفاة مشجع لمولودية الجزائر وإصابة آخرين في حادث سير بتونس</title>
      <link>https://www.france24.com/ar/sport/20261221-bus-crash</link>
      <guid>guid-crash</guid>
      <pubDate>${pub(-1 * 3600 * 1000)}</pubDate>
      <description><![CDATA[لقي مناصر مصرعه في حادث سير بتونس خلال رحلة العودة.]]></description>
    </item>
    <item>
      <title>Mercato : ça avance sérieusement pour Rayan Aït-Nouri à Manchester</title>
      <link>https://www.france24.com/fr/sport/french-title</link>
      <guid>guid-fr</guid>
      <pubDate>${pub(-1 * 3600 * 1000)}</pubDate>
      <description>Les négociations avancent sérieusement pour le joueur.</description>
    </item>
  </channel>
</rss>`;

const ennaharXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>النهار أونلاين</title>
    <link>https://www.ennaharonline.com</link>
    <item>
      <title><![CDATA[جوفنتوس على بعد خطوة من ضم آيت نوري &amp; تعزيز الجبهة اليسرى]]></title>
      <link>https://www.ennaharonline.com/%d8%ac%d9%88%d9%81%d9%86%d8%aa%d9%88%d8%b3-%d8%b9%d9%84%d9%89-%d8%a8%d8%b9%d8%af-%d8%ae%d8%b7/</link>
      <dc:creator><![CDATA[محرر رياضي]]></dc:creator>
      <pubDate>${pub(-4 * 3600 * 1000)}</pubDate>
      <category><![CDATA[رياضة]]></category>
      <guid isPermaLink="false">https://www.ennaharonline.com/?p=1680482</guid>
      <description><![CDATA[يبدو الدولي الجزائري ريان آيت نوري قريباً من خوض تجربة جديدة في الملاعب الأوروبية، بعدما دخل نادي جوفنتوس الإيطالي في مفاوضات متقدمة من أجل التعاقد معه. كشف تقارير صحفية أن المحادثات بدأت تسير بشكل سريع […]]]></description>
      <content:encoded><![CDATA[<p>يبدو الدولي الجزائري...</p><p><img src="https://www.ennaharonline.com/wp-content/uploads/2026/12/mail.google-32.png" /></p><p><img src="https://www.ennaharonline.com/wp-content/uploads/2026/12/aitnouri-150x150.jpg" /></p>The post [جوفنتوس] appeared first on [النهار أونلاين](https://www.ennaharonline.com/).]]></content:encoded>
    </item>
    <item>
      <title>شرطة العاصمة تطيح بشبكة إجرامية مختصة في ترويج المخدرات</title>
      <link>https://www.ennaharonline.com/crime-news/</link>
      <pubDate>${pub(-2 * 3600 * 1000)}</pubDate>
      <description><![CDATA[تمكنت مصالح الشرطة من تفكيك شبكة تروّج المخدرات وضبط كميات معتبرة منها.]]></description>
    </item>
    <item>
      <title>بخار وأخبار قديمة جداً من الملاعب: مباراة أقيمت منذ أيام طويلة</title>
      <link>https://www.ennaharonline.com/very-old-match/</link>
      <pubDate>${pub(-4 * 24 * 3600 * 1000)}</pubDate>
      <description><![CDATA[مولودية الجزائر تعلن عن أخبار قديمة تعود لأربعة أيام ماضية للتأكد من عدم نشرها اليوم.]]></description>
    </item>
  </channel>
</rss>`;

const echoroukXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>الشروق أونلاين</title>
    <link>https://www.echoroukonline.com</link>
    <item>
      <title><![CDATA[قيمتها مليون دولار.. «أوبن إيه آي» يتمكن من حل أصعب مسألة رياضية!]]></title>
      <link>https://www.echoroukonline.com/ai-math/</link>
      <pubDate>${pub(-1 * 3600 * 1000)}</pubDate>
      <description><![CDATA[أعلنت شركة أوبن إيه آي أنها نجحت في حل مسألة رياضية معقدة في نظرية الأعداد.]]></description>
    </item>
    <item>
      <title><![CDATA[قمة الرابطة الأولى: شباب بلوزداد يستضيف شبيبة القبائل في موعد كروي مرتقب]]></title>
      <link>https://www.echoroukonline.com/football-crbs-jsk/</link>
      <pubDate>${pub(-5 * 3600 * 1000)}</pubDate>
      <description><![CDATA[تتجه أنظار عشاق كرة القدم في الجزائر إلى المواجهة المرتقبة بين شباب بلوزداد وشبيبة القبائل لحساب مباريات الرابطة الأولى لكرة القدم المحترفة.]]></description>
      <enclosure url="https://www.echoroukonline.com/wp-content/uploads/2026/12/crb-derby.jpg" type="image/jpeg" length="12345" />
    </item>
  </channel>
</rss>`;

await test("مُحلّل RSS يستخرج العنوان النظيف، الرابط المباشر (بلا utm)، الصورة الملائمة، ويحذف […]", () => {
  const items = parseRssFeed(ennaharXml, "النهار أونلاين");
  assert.equal(items.length, 3);
  const first = items[0];
  assert.ok(first.title.includes("&"), "يجب فك ترميز &amp;");
  assert.ok(!first.link.includes("utm_"), "لا تبقى معاملات تتبع في الرابط");
  assert.ok(!first.summary.includes("[…]"), "يجب إزالة علامة اقتطاع الوسم [...]");
  assert.ok(!first.summary.includes("appeared first on"), "لا تسريب لتذييل الووردبريس");
  assert.ok(first.summary.includes("المفاوضات") || first.summary.includes("جوفنتوس") || first.summary.includes("آيت نوري"));
  assert.ok(first.imageUrl.includes("aitnouri.jpg") && !first.imageUrl.includes("mail.google"), `الصورة المختارة غير متوقعة: ${first.imageUrl}`);
});

await test("الفلاتر تمرّر كرة القدم فقط بالعربية، وترفض اليد، المخدرات، الحوادث، الفرنسية، «مسألة رياضية» لذكاء اصطناعي!", () => {
  const all = [
    ...parseRssFeed(franceXml, "فرانس24"),
    ...parseRssFeed(ennaharXml, "النهار أونلاين"),
    ...parseRssFeed(echoroukXml, "الشروق أونلاين"),
  ];
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-hb")).ok, false, "خبر كرة اليد يجب رفضه");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-crash")).ok, false, "خبر حادث مرور يجب رفضه");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-fr")).ok, false, "عنوان بالفرنسية يجب رفضه");
  assert.equal(classifyFootballItem(all.find((i) => i.link.includes("crime-news"))).ok, false, "خبر المخدرات يجب رفضه");
  assert.equal(classifyFootballItem(all.find((i) => i.link.includes("ai-math"))).ok, false, "«مسألة رياضية في الرياضيات» ليست كرة قدم!");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-1")).ok, true, "خبر المولودية في أفريقيا يجب قبوله");
  assert.equal(classifyFootballItem(all.find((i) => i.link.includes("crbs-jsk"))).ok, true, "خبر قمة الرابطة الجزائرية يجب قبوله");
});

await test("نافذة الأخبار الحديثة تمنع الخبر القديم (4 أيام) و«الذاكرة» تمنع نشر نفس الخبر مرتين", () => {
  const raw = [
    ...parseRssFeed(franceXml, "فرانس24"),
    ...parseRssFeed(ennaharXml, "النهار أونلاين"),
    ...parseRssFeed(echoroukXml, "الشروق أونلاين"),
  ];
  const st = defaultState();
  const list = getEligibleNews(raw, st, NOW);
  assert.ok(!list.some((i) => i.link.includes("very-old-match")), "الخبر القديم مرفوض");
  assert.ok(!list.some((i) => i.guid === "guid-crash"));
  assert.ok(!list.some((i) => i.link.includes("crime-news")));
  assert.ok(list[0].title.includes("مولودية") || list[0].title.includes("شباب بلوزداد") || list[0].title.includes("بلوزداد"), "الأولوية للأخبار الجزائرية المحلية!");

  // نسجّل أعلى خبر كأنه أُرسل الآن ثم نعيد الفحص
  const firstChosen = list[0];
  st.sentNews[firstChosen.canonicalLink] = NOW;
  st.sentNewsTitles.push({ title: firstChosen.title, ts: NOW });
  const afterList = getEligibleNews(raw, st, NOW);
  assert.ok(!afterList.some((i) => i.canonicalLink === firstChosen.canonicalLink), "نفس الرابط لا يُعاد أبداً");
});

await test("تشابه عناوين الخبر نفسه من جريدتين يُكتشف ولا يتكرر في المنشورات", () => {
  assert.equal(titlesSimilar("مخطط أمني خاص بقمة شباب بلوزداد وشبيبة القبائل يوم الثلاثاء", "مخطط أمني خاص بقمة شباب بلوزداد وشبيبة القبائل"), true);
  assert.equal(titlesSimilar("تعيين جيلالي بهلول مدرباً جديداً لمولودية وهران", "موعد مباراة شبيبة القبائل وشباب بلوزداد في الجولة القادمة"), false);
});

await test("طول المنشور المصوّر (كابشن) لا يتجاوز 1024 حرفاً حتى مع روابط طويلة وعناوين ضخمة", () => {
  const longItem = {
    title: "عنوان طويل جداً ".repeat(40),
    summary: "جملة اختبارية طويلة يجب قصّها بشكل نظيف دون كسر وسم التنسيق. ".repeat(25),
    link: "https://example.com/" + "x".repeat(800),
    sourceName: "صحيفة تجريبية رياضية",
    bucket: "algeria-league",
  };
  const p = composeNewsPost(longItem);
  assert.ok(p.caption.length <= 1024, `الكابشن طوله ${p.caption.length}`);
  assert.ok(p.caption.includes("<b>") && p.caption.includes("</b>"));

  const tips = loadTips();
  for (const t of tips) {
    const tp = composeTipPost(t, "https://almudraj.pages.dev");
    assert.ok(tp.caption.length <= 1024, `كابشن النصيحة ${t.id} طويل: ${tp.caption.length}`);
  }

  for (const a of loadSiteArticles()) {
    const ap = composeArticlePost(a, "https://almudraj.pages.dev");
    assert.ok(ap.caption.length <= 1024, `كابشن المقال ${a.slug} طويل: ${ap.caption.length}`);
  }
});

await test("حماية التاريخ: «معاينة مباراة 22 ديسمبر» لا تُرسل في 30 ديسمبر ولا تُكرر أبداً بعد يومها", () => {
  const articles = loadSiteArticles();
  const dec30 = Date.parse("2026-12-30T20:00:00+01:00");
  const st = defaultState();
  const eligibleDec30 = getEligibleArticles(articles, st, dec30);
  assert.ok(!eligibleDec30.some((a) => a.slug === "crb-jsk-dec22-preview"), "لا يجوز نشر معاينة 22 ديسمبر في 30 ديسمبر!");
  assert.ok(!eligibleDec30.some((a) => a.slug === "usma-mca-algiers-derby-dec25-2026"), "لا يجوز نشر مقال ديربي 25 ديسمبر في 30 ديسمبر!");

  // مقال دائم أُرسل قبل 10 أيام يبقى على فترة انتظار (21 يوماً) لكنه يعود للأهلية بعد 22 يوماً
  const evergreenSlug = eligibleDec30.find((a) => a.evergreen).slug;
  st.articleSentAt[evergreenSlug] = dec30 - 10 * 86400000;
  assert.ok(!getEligibleArticles(articles, st, dec30).some((a) => a.slug === evergreenSlug));
  assert.ok(getEligibleArticles(articles, st, dec30 + 12 * 86400000).some((a) => a.slug === evergreenSlug));
});

await test("دورة النصائح الـ48 تمر بكل النصائح دون تكرار أي واحدة طوال 48 مرة", () => {
  const tips = loadTips();
  const st = defaultState();
  const used = new Set();
  for (let i = 0; i < 48; i++) {
    const t = pickTip(tips, st);
    assert.ok(t && !used.has(t.id), `تكررت النصيحة في التكرار رقم ${i}`);
    used.add(t.id);
    st.tipSentAt[t.id] = i;
  }
  assert.equal(used.size, 48);
});

/* ── اختبار محاكاة كامل لخادم Telegram Bot API (بدون إنترنت ودون لمس القناة) ── */

await test("محاكاة كاملة: إرسال بالصورة -> فشل الصورة يتحول تلقائياً لنص -> تُحفظ الذاكرة في الملف -> لا يكرر المقال/الخبر", async () => {
  const fixtureDir = path.join(tmpRoot, "fixtures");
  fs.mkdirSync(fixtureDir, { recursive: true });
  fs.writeFileSync(path.join(fixtureDir, "feed-1.xml"), franceXml, "utf8");
  fs.writeFileSync(path.join(fixtureDir, "feed-2.xml"), ennaharXml, "utf8");
  fs.writeFileSync(path.join(fixtureDir, "feed-3.xml"), echoroukXml, "utf8");
  process.env.RSS_FIXTURE_DIR = fixtureDir;

  const calls = [];
  let simulatePhotoFail = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body || "{}"));
    calls.push({ url: String(url), method: String(url).split("/").pop(), body });
    if (simulatePhotoFail && String(url).endsWith("/sendPhoto")) {
      return { ok: false, status: 400, json: async () => ({ ok: false, description: "Bad Request: failed to get HTTP URL content" }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: calls.length } }) };
  };

  try {
    const stateFile = path.join(tmpRoot, "state.json");
    const baseToken = process.env.TELEGRAM_BOT_TOKEN;
    process.env.TELEGRAM_BOT_TOKEN = "123456:FAKE_TEST_TOKEN_FOR_OFFLINE_CHECK_ONLY";

    // 1) تجربة إرسال خبر بقوة (الحارس فرض صورة الصحيفة) — ستنجح بالصورة
    const r1 = await runAutopost({ mode: "news", nowMs: NOW, stateFile, siteUrl: "https://almudraj.pages.dev" });
    assert.equal(r1.ok, true);
    assert.equal(r1.type, "news");
    assert.ok(calls[0].url.startsWith("https://api.telegram.org/bot123456"), "يستدعي خادم تيليجرام الرسمي بشكل صحيح");
    assert.equal(calls[0].body.chat_id, DEFAULT_CHAT_ID, "القناة الافتراضية هي @SportNews2300");
    assert.ok(calls[0].body.caption.includes("https://t.me/SportNews2300"), "رابط القناة موجود داخل النص للتوجيه");
    assert.ok(calls.length === 1);

    // 2) محاكاة فشل صورة الحارس: المنشور الثاني (من الوضع التلقائي) يجب أن يرسل كنص بنجاح!
    simulatePhotoFail = true;
    const beforeCount = calls.length;
    // نطلب خبراً من الوضع اليدوي الإضافي لكن تلقائياً بحيث لا نسمح بأن يفشل الرابط الأول في المحاكاة ونرى الاحتياط:
    await runAutopost({ mode: "tip", nowMs: NOW + 3600000, stateFile, siteUrl: "https://almudraj.pages.dev" });
    const newCalls = calls.slice(beforeCount);
    // قد يرسل صورة بنجاح إن لم نطلب فشلها لكل الكل — هنا طلبنا فشل كل sendPhoto:
    const tipMsgs = newCalls.filter((c) => c.method === "sendMessage");
    assert.ok(tipMsgs.length >= 1, "عند رفض تيليجرام للصورة يجب إرسال النص مباشرة بدلاً من التوقف!");
    assert.ok(tipMsgs[0].body.text.length > 80);

    // 3) إرسال مقال محدد (--article) ثم محاولة إرساله مجدداً من القائمة التلقائية يجب ألا تختاره!
    simulatePhotoFail = false;
    const specSlug = "football-formations-simple-guide";
    const rA = await runAutopost({ articleSlug: specSlug, nowMs: NOW + 7200000, stateFile, siteUrl: "https://almudraj.pages.dev" });
    assert.equal(rA.ok, true);
    assert.ok(rA.title.includes("4-3-3") || rA.title.includes("الخطط"));

    const stSaved = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    assert.ok(stSaved.articleSentAt[specSlug] > 0, "الذاكرة تسجل وقت إرسال هذا المقال في ملف مستمر!");

    // 4) وضع dry-run لا يغيّر الملف ولا يرسل شيئاً
    const before = fs.readFileSync(stateFile, "utf8");
    const callsBeforeDry = calls.length;
    await runAutopost({ mode: "tip", nowMs: NOW + 10800000, stateFile, dryRun: true });
    assert.equal(fs.readFileSync(stateFile, "utf8"), before, "dry-run لا يكتب الذاكرة");
    assert.equal(calls.length, callsBeforeDry, "dry-run لا يتصل بالشبكة إطلاقاً");

    // 5) وضع الأخبار الاحتياطي من Fixtures يعمل حتى لو غاب أحد التغذيات (ملف مكسور لملف ثالث فارغ فيه HTML وليس XML)
    fs.writeFileSync(path.join(fixtureDir, "feed-3.xml"), "<html><body>403 Forbidden Challenge</body></html>", "utf8");
    const rawFetched = (await import("./telegram-autopost.mjs")).fetchAllRssItems;
    const fetched = await rawFetched(undefined, { fixtureDir });
    assert.ok(fetched.length > 0, "حتى عند تعطّل أحد المصادر يستمر عمل المصادر الأخرى");

    process.env.TELEGRAM_BOT_TOKEN = baseToken || "";
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.RSS_FIXTURE_DIR;
  }
});

await test("أخبار التغذية المصوّرة يمكن إرسالها كنص خالص بخيار إخفاء معاينة المصدر الخارجي ليبقى المنشور منسقاً", () => {
  const fItems = parseRssFeed(franceXml, "فرانس24");
  const mca = fItems.find((x) => x.guid === "guid-1");
  const m = { ...mca, bucket: "africa-caf" };
  const post = composeNewsPost(m);
  assert.equal(post.disablePreview, true, "تعطيل بطاقة المعاينة للمواقع الخارجية يمنع إعلانات المصدر من طغيانها على القناة");
  assert.ok(post.text.includes("المصدر: فرانس24"), "اسم المصدر يظهر بشكل أصيل وواضح");
});

await test("تنظيف ملخصات يمكن أن تكون فيها وسوم HTML وروابط خارجية مزعجة", () => {
  const s = cleanSummary("<p>فاز الفريق الجزائري بلقب رائع. <a href='https://evil.example'>اضغط هنا</a></p>The post Test appeared first on Site.");
  assert.ok(s.includes("فاز الفريق الجزائري بلقب رائع."));
  assert.ok(!s.includes("<p>") && !s.includes("http"));
});

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(`\n🎉 جميع الاختبارات (${passed}) نجحت بنجاح! النظام جاهز للعمل الحقيقي على قناتك.`);
