#!/usr/bin/env node
/**
 * اختبارات شاملة (بدون أي إنترنت خارجي أو حزم npm خارجية) لنظام النشر في قناة Sport News على تيليجرام (@SportNews2300).
 * التشغيل: npm run test:telegram
 *
 * ما تغطيه هذه الاختبارات:
 * - فلاتر «كرة القدم فقط» ومنع السياسة والحوادث والملاكمة وكرة اليد.
 * - استخراج المتن الكامل من كووورة (<p> في <article>)، سكاي (تداخل <article> وSet يمنع تكرار الفقرات)، وRT (المرساة + التوقف عند «المصدر:» + تجاهل التغريدات والروابط والبطاقات السياسية).
 * - كتابة الخبر كاملاً داخل رسائل القناة نفسها: لا «تفاصيل» ولا «المصدر» ولا روابط خارجية ولا معاينة رابط (disablePreview = true).
 * - تصريحات اللاعبين الحقيقية بين علامتي التنصيص من المقالات فقط (لا اختلاق ولا تكرار).
 * - التشكيلات: pre فقط، لا تُنشر قبل اكتمال 11 أساسياً لكل فريق، وتُنشر مرة واحدة بالعربية مع الخطة إن توفرت وحذف سطرها إن غابت.
 * - أحداث المباريات الجارية: الأهداف والمسجلون والدقائق والنتيجة، هدف في مرماه، الطرد (وصفراء ثانية)، الأهداف الملغية بـVAR دون تكرار زوج VAR، تجميع الصفراء والتسلل في رسالة مستجدات واحدة، وصافرة النهاية مع حفظ الذاكرة بين الجولات.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  parseFrontmatter,
  loadSiteArticles,
  parseRssFeed,
  classifyFootballItem,
  titlesSimilar,
  cleanSummary,
  cleanArticleUrl,
  stripHtmlToPlain,
  composeNewsPost,
  composeTipPost,
  composeArticlePost,
  sendVideoMultipart,
  DEFAULT_CHAT_ID,
} from "./lib/telegram-common.mjs";

import {
  classifyEspnVideoTitle,
  extractEspnMp4Url,
  matchEspnGoalToEvent,
  composeGoalVideoCaption,
  extractJwMediaIds,
  classifyBundesligaVideo,
  composeBundesligaCaption,
  pickJwMp4Source,
  runVideoCoverage,
  isCleanArabicVideoCaption,
} from "./lib/video-posts.mjs";

import {
  runAutopost,
  defaultState,
  pruneState,
  mergeStates,
  getEligibleArticles,
  getEligibleNews,
  pickTip,
  loadTips,
  preferredOrderForHour,
  fetchAllRssItems,
  RSS_SOURCES,
  NEWS_MAX_AGE_HOURS,
} from "./telegram-autopost.mjs";

import {
  extractArticleParagraphs,
  isSufficientBody,
  extractStatementsFromParagraphs,
} from "./lib/article-body.mjs";

import {
  arabicPlayerName,
  arabicTeamName,
} from "./lib/football-dictionary.mjs";

import { parseNotifyArgs } from "./telegram-notify.mjs";
import { hasActiveOtherRun, runHeartbeatGuard } from "./heartbeat-guard.mjs";
import { findLegacyStubIds } from "./clean-legacy-stubs.mjs";
import {
  OFFICIAL_LIVE_SOURCES,
  classifyOfficialLiveTitle,
  extractOfficialPageCandidates,
  extractLiveVideoRenderers,
  runOfficialLiveCoverage,
} from "./lib/official-live.mjs";

import {
  loadVerifiedLocalFixtures,
  composeMatchPoll,
  buildChannelShareUrl,
  runGrowthCoverage,
  scoreEspnPollMatch,
  WELCOME_MESSAGE_TEXT,
} from "./lib/growth.mjs";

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
const FAKE_TOKEN = "123456:FAKE_OFFLINE_TOKEN_FOR_TESTS_ONLY";
process.env.TELEGRAM_BOT_TOKEN = FAKE_TOKEN;

function mockResp(status, data) {
  const textStr = typeof data === "string" ? data : JSON.stringify(data ?? {});
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : `HTTP ${status}`,
    json: async () => (typeof data === "string" ? JSON.parse(data) : data),
    text: async () => textStr,
  };
}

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

await test("مكتبة النصائح: 48 بطاقة فريدة وروابط مقالاتها وأغلفتها حقيقية وموجودة (للاستعمال اليدوي)", () => {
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

await test("الترتيب الدائم هو الأخبار والمباريات وRSS_SOURCES حافظ ترتيبه حرفياً", () => {
  for (const h of [0, 5, 9, 13, 17, 21, 23]) {
    assert.deepEqual(preferredOrderForHour(h), ["news"], `في الساعة ${h} يجب أن يبقى العمل على الأخبار`);
  }
  assert.deepEqual(
    RSS_SOURCES.map((s) => s.url),
    [
      "https://feeds.footballco.com/kooora/feed/6p5bsxot7te8yick",
      "https://www.skynewsarabia.com/web/rss/sport.xml",
      "https://arabic.rt.com/rss/sport/",
      "https://www.france24.com/ar/sport/rss",
      "https://www.ennaharonline.com/feed/",
      "https://www.echoroukonline.com/feed/",
    ],
    "ترتيب مصادر RSS الستة محفوظ حرفياً لأن fixtures تعتمد على feed-1..feed-6"
  );
  const args = parseNotifyArgs(["--max=1", "a.md", "b.md"]);
  assert.equal(args.max, 1);
  assert.deepEqual(args.files, ["a.md", "b.md"]);
});

/* ── تجهيز تغذيات XML اصطناعية بأحدث بيانات وتواريخ الآن ── */

const NOW = Date.parse("2026-12-22T10:00:00+01:00"); // الثلاثاء 22 ديسمبر 2026 الساعة 10:00 بتوقيت الجزائر
const pub = (offsetMs) => new Date(NOW + offsetMs).toUTCString();

const worldXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>كووورة</title>
    <item>
      <title><![CDATA[ثنائية رائعة.. ريال مدريد يسحق سوسيداد برباعية ويقترب من اللقب]]></title>
      <link>https://www.kooora.com/news/real-madrid-sociedad-123456?utm_medium=feed&amp;utm_id=6p5bsxot7te8yick</link>
      <guid>guid-w1</guid>
      <pubDate>${pub(-2 * 3600 * 1000)}</pubDate>
      <description><![CDATA[قدم ريال مدريد واحدة من أفضل مبارياته هذا الموسم في الليغا وتألق فينيسيوس وبيلينغهام بهدفين لكل منهما.]]></description>
      <media:content type="image/svg+xml" url="https://www.kooora.com/assets/images/kooora_logo.svg?v=1.112.1" />
      <media:content type="image/jpeg" url="https://images.kooora.com/real-madrid-win.jpg" />
    </item>
    <item>
      <title><![CDATA[هالاند على رادار برشلونة.. صفقة القرن تتحرك في الميركاتو]]></title>
      <link>https://www.kooora.com/news/haaland-barca-talks</link>
      <guid>guid-w2</guid>
      <pubDate>${pub(-90 * 60 * 1000)}</pubDate>
      <description><![CDATA[تتزايد التكهنات بشأن إمكانية انتقال إيرلينج هالاند، مهاجم مانشستر سيتي، إلى برشلونة في سوق الانتقالات المقبلة.]]></description>
      <enclosure type="image/jpeg" url="https://images.kooora.com/haaland-barca.jpg" length="40000" />
    </item>
    <item>
      <title><![CDATA[مورينيو يعبر عن أسفه لإبقاء فينيسيوس بديلا]]></title>
      <link>https://www.kooora.com/news/mourinho-vinicius-bench</link>
      <guid>guid-w3</guid>
      <pubDate>${pub(-30 * 60 * 1000)}</pubDate>
      <description><![CDATA[أبدى البرتغالي جوزيه مورينيو أسفه لعدم الدفع بفينيسيوس أساسياً في تشكيلة الفريق خلال مواجهة ريال مدريد الماضية.]]></description>
    </item>
    <item>
      <title>غاساما يسجل أسرع ضربة قاضية في تاريخ "بي إف إل"</title>
      <link>https://example-sport.com/mma-bfl-knockout</link>
      <guid>guid-w4</guid>
      <pubDate>${pub(-1 * 3600 * 1000)}</pubDate>
      <description><![CDATA[حقق المقاتل فوزاً سريعاً بالضربة القاضية في منافسات الملاكمة والفنون القتالية المختلطة.]]></description>
    </item>
    <item>
      <title>رئيس غلطة سراي: شكوى إسرائيل لدى يويفا لن تغير موقفنا الداعم لغزة</title>
      <link>https://example-sport.com/politics-gala</link>
      <guid>guid-w5</guid>
      <pubDate>${pub(-1 * 3600 * 1000)}</pubDate>
      <description><![CDATA[تصريحات سياسية حول غزة وإسرائيل من رئيس النادي.]]></description>
    </item>
    <item>
      <title>مخطط أمني خاص بقمة شباب بلوزداد وشبيبة القبائل يوم الثلاثاء</title>
      <link>https://www.ennaharonline.com/sec-mcb-jsk/</link>
      <guid>guid-w6</guid>
      <pubDate>${pub(-1 * 3600 * 1000)}</pubDate>
      <description><![CDATA[تعلن مصالح الأمن عن مخطط أمني خاص بمباراة الرابطة الأولى يوم الثلاثاء بملعب 20 أوت 1955.]]></description>
    </item>
    <item>
      <title>Arsenal 3-2 Manchester United | Highlights</title>
      <link>https://example-sport.com/en-highlights</link>
      <guid>guid-w7</guid>
      <pubDate>${pub(-20 * 60 * 1000)}</pubDate>
      <description><![CDATA[أهداف اللقاء.]]></description>
    </item>
  </channel>
</rss>`;

const franceXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>فرانس24 - رياضة</title>
    <item>
      <title><![CDATA[دوري أبطال أفريقيا: المولودية تسقط الإفريقي وتواصل مشوارها القاري]]></title>
      <link>https://www.france24.com/ar/sport/20261222-test-mca-cafcl</link>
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

const skyXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>أخبار الرياضة وكرة القدم | سكاي نيوز عربية</title>
    <item>
      <title>رغم النقص العددي.. أستون فيلا يهزم تشيلسي بثنائية</title>
      <link>https://www.skynewsarabia.com/sport/1912783-villa-chelsea-result</link>
      <guid>guid-s1</guid>
      <pubDate>${pub(-20 * 60 * 1000)}</pubDate>
      <description>أحرز أستون فيلا ثنائية في مرمى تشيلسي في الدوري الإنجليزي الممتاز رغم اللعب بعشرة لاعبين.</description>
      <media:content type="image/jpeg" url="https://www.skynewsarabia.com/asset/images/villa-chelsea.jpg" />
    </item>
    <item>
      <title>"تجنب الهبوط" يحسم مصير مرموش في مانشستر سيتي</title>
      <link>https://www.skynewsarabia.com/sport/1912396-marmoush-future</link>
      <guid>guid-s2</guid>
      <pubDate>${pub(-5 * 3600 * 1000)}</pubDate>
      <description>تقارير إنجليزية تكشف موقف مانشستر سيتي من مهاجمه المصري مرموش في سوق الانتقالات الشتوية القادمة.</description>
      <media:thumbnail url="https://www.skynewsarabia.com/asset/20.3.0/1643203816/images/sna_logo.png" />
    </item>
  </channel>
</rss>`;

const rtXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>RT Arabic الرياضة</title>
    <item>
      <title>8 أهداف في تعادل مثير بين الاتحاد والشباب بدوري "روشن"</title>
      <link>https://rtarabic.com/sport/1866252-roshn-draw/</link>
      <guid>guid-rt1</guid>
      <pubDate>${pub(-55 * 60 * 1000)}</pubDate>
      <description><![CDATA[<p>شهدت مباراة الاتحاد والشباب في الدوري السعودي (دوري روشن) مهرجاناً تهديفياً بثمانية أهداف انتهى بالتعادل المثير في الدقائق الأخيرة على ملعب الجوهرة المشعة.</p>]]></description>
      <enclosure type="image/jpeg" url="https://rtarabic.test/images/saudi-league-match.jpg" />
    </item>
  </channel>
</rss>`;

const ennaharXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>النهار أونلاين</title>
    <item>
      <title><![CDATA[جوفنتوس على بعد خطوة من ضم آيت نوري &amp; تعزيز الجبهة اليسرى]]></title>
      <link>https://www.ennaharonline.com/juventus-ait-nouri/</link>
      <pubDate>${pub(-4 * 3600 * 1000)}</pubDate>
      <description><![CDATA[يبدو الدولي الجزائري ريان آيت نوري قريباً من خوض تجربة جديدة في الملاعب الأوروبية، بعدما دخل نادي جوفنتوس الإيطالي في مفاوضات متقدمة من أجل التعاقد معه. […]]]></description>
      <content:encoded><![CDATA[<p>يبدو الدولي الجزائري...</p><p><img src="https://www.ennaharonline.com/wp-content/uploads/2026/12/mail.google-32.png" /></p><p><img src="https://www.ennaharonline.com/wp-content/uploads/2026/12/aitnouri-150x150.jpg" /></p>The post [جوفنتوس] appeared first on [النهار أونلاين](https://www.ennaharonline.com/).]]></content:encoded>
    </item>
    <item>
      <title>شرطة العاصمة تطيح بشبكة إجرامية مختصة في ترويج المخدرات</title>
      <link>https://www.ennaharonline.com/crime-news/</link>
      <pubDate>${pub(-2 * 3600 * 1000)}</pubDate>
      <description><![CDATA[تمكنت مصالح الشرطة من تفكيك شبكة تروّج المخدرات وضبط كميات معتبرة منها.]]></description>
    </item>
    <item>
      <title>مباراة في الرابطة الأولى شهدت أحداثاً قديمة جداً في الملاعب</title>
      <link>https://www.ennaharonline.com/very-old-match/</link>
      <pubDate>${pub(-20 * 3600 * 1000)}</pubDate>
      <description><![CDATA[مولودية الجزائر خاضت مواجهة تعود لعشرين ساعة خلت، وهي أقدم من نافذة أخبار اليوم لعدم نشرها وكأنها حديثة.]]></description>
    </item>
  </channel>
</rss>`;

const echoroukXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>الشروق أونلاين</title>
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
      <description><![CDATA[تتجه أنظار عشاق كرة القدم إلى مدرجات العاصمة لمتابعة مباراة قوية في الرابطة الأولى الجزائرية.]]></description>
      <enclosure url="https://www.echoroukonline.com/wp-content/uploads/2026/12/crb-derby.jpg" type="image/jpeg" length="12345" />
    </item>
  </channel>
</rss>`;

/* ── صفحات HTML اصطناعية تحاكي بنية مواقع كووورة وسكاي وRT بالضبط ── */

const KOOORA_PARAS = Array.from(
  { length: 12 },
  (_, i) =>
    `فقرة تفصيلية رقم ${i + 1}: قدّم ريال مدريد أداءً هجومياً رائعاً أمام ريال سوسيداد في الدوري الإسباني بفضل تحركات فينيسيوس وبيلينغهام وتمريراتهم المتقنة في وسط الميدان رقم ${100 + i}.`
);
KOOORA_PARAS[5] = `وتحدث كيليان مبابي بعد المباراة في تصريحات صحفية مؤكداً عزم الفريق على مواصلة الانتصارات وقال: «نحن نلعب كفريق واحد متكامل ونملك طموحاً كبيراً للفوز بجميع الألقاب الممكنة هذا الموسم» وسط فرحة كبيرة من الجماهير في المدرجات.`;

const koooraHtml = `<!doctype html><html><head>
<meta property="og:image" content="https://images.kooora.com/full-cover-real.jpg" />
<script>window.data = {ads: true};</script>
</head><body>
<header><p>الرئيسية | كووورة</p></header>
<article>
<h1>ثنائية رائعة.. ريال مدريد يسحق سوسيداد برباعية ويقترب من اللقب</h1>
${KOOORA_PARAS.map((p) => `<p>${p}</p>`).join("\n")}
<p><a href="https://www.kooora.com/other">اقرأ أيضا: أخبار أخرى من كووورة</a></p>
<p>المصدر: وكالات</p>
</article>
<footer><p>جميع الحقوق محفوظة</p></footer>
</body></html>`;

const SKY_PARAS = [
  "أحرز فريق أستون فيلا فوزاً ثميناً وغالياً على حساب ضيفه تشيلسي بثنائية نظيفة في قمة مباريات الجولة السادسة عشرة من الدوري الإنجليزي الممتاز على ملعب فيلا بارك الممتلئ بالجماهير.",
  "ورغم النقص العددي الذي تعرض له فريق المدرب في الشوط الثاني بعد بطاقة حمراء مباشرة، تماسك خط الدفاع بشكل استثنائي وأبطل مفعول هجمات الضيوف المتتالية.",
  "وجاء الهدف الأول في الدقيقة الثانية والعشرين بعد مجهود فردي رائع وتسديدة قوية سكنت الزاوية البعيدة لحارس المرمى، ليعمّ الفرح مدرجات ملعب فيلا بارك.",
  "وفي الوقت الذي ضغط فيه تشيلسي بحثاً عن هدف التعادل، استغل أستون فيلا هجمة مرتدة سريعة وأضاف الهدف الثاني الذي أنهى آمال الفريق اللندني في العودة.",
  "وبهذا الفوز يرفع أستون فيلا رصيده من النقاط في صدارة المتنافسين على المراكز الأوروبية بينما يظل تشيلسي يبحث عن حلول هجومية لإنهاء الفرص.",
  "وشهدت المباراة حضوراً جماهيرياً كثيفاً وحماساً كبيراً منذ الدقائق الأولى للقاء مع تفاعل واضح مع مجريات اللعب.",
];

const skyHtml = `<!doctype html><html><head><meta property="og:image" content="https://www.skynewsarabia.com/asset/images/villa-chelsea-real.jpg" /></head><body>
<article class="outer-article">
  <article class="inner-article-card">
    <p>${SKY_PARAS[0]}</p>
    <p>${SKY_PARAS[1]}</p>
  </article>
  <p>${SKY_PARAS[2]}</p>
  <p>${SKY_PARAS[3]}</p>
  <p>${SKY_PARAS[4]}</p>
  <p>${SKY_PARAS[5]}</p>
  <p>اقرأ أيضاً: أخبار أخرى من الموقع</p>
</article>
</body></html>`;

const RT_TITLE = "8 أهداف في تعادل مثير بين الاتحاد والشباب بدوري «روشن»";
const rtHtml = `<!doctype html><html><body>
<article>
<p>الكونغرس الأمريكي يصوت على مشروع قانون جديد حول أوكرانيا وروسيا في جلسة مغلقة اليوم</p>
<p>الرئيس الأوكراني زيلينسكي يعلن تصريحات حول النووي والسلاح في أوروبا اليوم</p>
<p>تطورات عسكرية وسياسية خطيرة في غزة وفلسطين وإسرائيل وحزب الله في المنطقة</p>
</article>
<div class="side-bar">
${Array.from({ length: 40 }, (_, i) => `<p>خبر جانبي قصير رقم ${i} لا علاقة له بالرياضة على الإطلاق</p>`).join("")}
</div>
<p>شهدت مباراة الاتحاد والشباب في الدوري السعودي لكرة القدم لقاءً مثيراً انتهى بالتعادل بأربعة أهداف لمثلها في روشن.</p>
<p>تألق المهاجمون في الدقائق العشرين الأولى ونجح الاتحاد في افتتاح التسجيل قبل أن يرد الشباب بهدفين متتاليين في الشوط الأول.</p>
<p>وقال مدرب الفريق بعد اللقاء: «أجرينا تعديلات تكتيكية مهمة بين الشوطين مكنتنا من العودة إلى أجواء اللقاء رغم صعوبة المنافسة».</p>
<p>وألغى حكم الفيديو هدفاً لفريق الشباب بداعي التسلل بعد مراجعة طويلة استغرقت نحو ثلاث دقائق وسط اعتراض اللاعبين.</p>
<p>وأكمل الشباب المباراة بعشرة لاعبين بعد طرد أحد لاعبي وسطه في الدقيقة 80 عقب حصوله على البطاقة الصفراء الثانية.</p>
<p>شاهد الفيديو الكامل على الموقع: https://t.co/xyz123 متابعة التغريدة الأصلية</p>
<p>المصدر: RT الرياضة</p>
<p>ليفربول يسقط أمام كريستال بالاس بثلاثية نظيفة في الدوري الإنجليزي وهذا خبر قديم من الجولة الرابعة عشرة</p>
<p>تعادل أرسنال مع برايتون بهدفين لكل منهما في مباراة أقيمت قبل عشرة أيام من الجولة الثانية عشرة</p>
</body></html>`;

await test("مُحلّل RSS يستخرج العنوان النظيف، الرابط القصير بلا utm، ويتجاهل شعارات المواقع وSVG", () => {
  const items = parseRssFeed(ennaharXml, "النهار أونلاين");
  assert.equal(items.length, 3);
  const first = items[0];
  assert.ok(first.title.includes("&"), "يجب فك ترميز &amp;");
  assert.ok(!first.link.includes("utm_"), "لا تبقى معاملات تتبع في الرابط");
  assert.ok(!first.summary.includes("[…]"), "يجب إزالة علامة اقتطاع الوسم [...]");
  assert.ok(!first.summary.includes("appeared first on"), "لا تسريب لتذييل الووردبريس");
  assert.ok(first.imageUrl.includes("aitnouri.jpg") && !first.imageUrl.includes("mail.google"), `الصورة المختارة غير متوقعة: ${first.imageUrl}`);

  const worldItems = parseRssFeed(worldXml, "كووورة");
  const w1 = worldItems.find((i) => i.guid === "guid-w1");
  assert.equal(w1.imageUrl, "https://images.kooora.com/real-madrid-win.jpg", "يرفض logo.svg ويختار صورة المباراة الحقيقية");
  const s2 = parseRssFeed(skyXml, "سكاي نيوز عربية").find((i) => i.guid === "guid-s2");
  assert.equal(s2.imageUrl, "", "شعار sna_logo.png لا يُقبل كصورة مباراة");

  const cleanUrl = cleanArticleUrl("https://www.kooora.com/%D8%AE%D8%A8%D8%B1/test-123/?utm_medium=feed&utm_source=x&traffic_source=rss");
  assert.equal(cleanUrl, "https://www.kooora.com/%D8%AE%D8%A8%D8%B1/test-123");
});

await test("الفلاتر تمرّر كرة القدم العالمية وتطرد اليد والملاكمة والمخدرات والحوادث ومخطط الأمن والسياسة والإنجليزية", () => {
  const all = [
    ...parseRssFeed(worldXml, "كووورة"),
    ...parseRssFeed(franceXml, "فرانس24"),
    ...parseRssFeed(ennaharXml, "النهار أونلاين"),
    ...parseRssFeed(echoroukXml, "الشروق أونلاين"),
    ...parseRssFeed(rtXml, "RT الرياضة"),
  ].filter((v, i, a) => a.findIndex((x) => x.link === v.link) === i);

  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-hb")).ok, false, "خبر كرة اليد يجب رفضه");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-crash")).ok, false, "خبر حادث مرور يجب رفضه");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-fr")).ok, false, "عنوان بالفرنسية يجب رفضه");
  assert.equal(classifyFootballItem(all.find((i) => i.link.includes("crime-news"))).ok, false, "خبر المخدرات يجب رفضه");
  assert.equal(classifyFootballItem(all.find((i) => i.link.includes("ai-math"))).ok, false, "«مسألة رياضية في الرياضيات» ليست كرة قدم!");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-w4")).ok, false, "الملاكمة والضربة القاضية ليست كرة قدم");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-w5")).ok, false, "خبر سياسي مرفوض");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-w6")).ok, false, "«مخطط أمني» مرفوض نهائياً!");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-w7")).ok, false, "العنوان الإنجليزي مرفوض");

  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-1")).ok, true, "خبر المولودية في أفريقيا يقبل");
  assert.equal(classifyFootballItem(all.find((i) => i.link.includes("crbs-jsk"))).ok, true, "خبر قمة الرابطة الكروي يقبل");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-rt1")).ok, true, "عنوان فيه دوري روشن يقبل");
});

await test("الأخبار العالمية والنتائج والميركاتو في الصدارة ونافذة 12 ساعة تمنع القديم والتكرار", () => {
  const raw = [
    ...parseRssFeed(worldXml, "كووورة"),
    ...parseRssFeed(skyXml, "سكاي نيوز عربية"),
    ...parseRssFeed(rtXml, "RT الرياضة"),
    ...parseRssFeed(franceXml, "فرانس24"),
    ...parseRssFeed(ennaharXml, "النهار أونلاين"),
    ...parseRssFeed(echoroukXml, "الشروق أونلاين"),
  ];
  const st = defaultState();
  const list = getEligibleNews(raw, st, NOW);

  assert.equal(NEWS_MAX_AGE_HOURS, 12);
  assert.ok(!list.some((i) => i.link.includes("very-old-match")));
  assert.ok(!list.some((i) => i.guid === "guid-crash"));
  assert.ok(!list.some((i) => i.link.includes("crime-news")));
  assert.ok(!list.some((i) => i.guid === "guid-w6"));
  assert.ok(list.length >= 8);

  assert.equal(list[0].scope, "world");
  assert.equal(list[0].bucket, "world-results");
  assert.ok(list[0].priority >= 160);
  assert.ok(list.slice(0, 5).every((i) => i.scope === "world"));

  const firstBatchTitles = new Set(list.slice(0, 5).map((i) => i.title));
  for (const item of list.slice(0, 5)) {
    st.sentNews[item.canonicalLink] = NOW;
    st.sentNewsTitles.push({ title: item.title, ts: NOW });
  }
  const nextList = getEligibleNews(raw, st, NOW + 20 * 60 * 1000);
  assert.ok(!nextList.some((i) => firstBatchTitles.has(i.title)));
});

await test("تشابه عناوين الخبر نفسه يُكتشف بين المصادر ولا يكرر نتيجة نفس المباراة ولا القنوات الناقلة", async () => {
  assert.equal(titlesSimilar("ريال مدريد يسحق برشلونة بثلاثية في الكلاسيكو", "ريال مدريد يسحق برشلونة بثلاثية في الكلاسيكو"), true);
  assert.equal(titlesSimilar("تعيين جيلالي بهلول مدرباً جديداً لمولودية وهران", "موعد مباراة شبيبة القبائل وشباب بلوزداد في الجولة القادمة"), false);

  const { newsStoriesOverlap } = await import("./telegram-autopost.mjs");
  assert.equal(newsStoriesOverlap('ثنائية أليسون تقود أستون فيلا "المنقوص" إلى الفوز على تشيلسي', 'رغم النقص العددي.. أستون فيلا يهزم تشيلسي بثنائية'), true);
  assert.equal(newsStoriesOverlap('الهلال يكتسح الرياض برباعية وينفرد بصدارة دوري روشن', '8 أهداف في تعادل مثير بين الاتحاد والشباب بدوري روشن'), false);
  assert.equal(classifyFootballItem({ title: "جدول مباريات الدوري الإسباني 2026-2027.. القنوات الناقلة والترتيب", summary: "برشلونة وريال مدريد" }).ok, false);
});

await test("حماية التاريخ للمقالات، ودورة النصائح الـ48 بدون تكرار", () => {
  const articles = loadSiteArticles();
  const dec30 = Date.parse("2026-12-30T20:00:00+01:00");
  const st = defaultState();
  assert.ok(!getEligibleArticles(articles, st, dec30).some((a) => a.slug === "crb-jsk-dec22-preview"));
  assert.ok(!getEligibleArticles(articles, st, dec30).some((a) => a.slug === "usma-mca-algiers-derby-dec25-2026"));

  const tips = loadTips();
  const st2 = defaultState();
  const used = new Set();
  for (let i = 0; i < 48; i++) {
    const t = pickTip(tips, st2);
    assert.ok(t && !used.has(t.id));
    used.add(t.id);
    st2.tipSentAt[t.id] = i;
  }
  assert.equal(used.size, 48);
});

/* ═════════════ اختبارات المتن الكامل داخل القناة (كووورة + سكاي + RT) ═════════════ */

await test("استخراج المتن الحقيقي: كووورة نظيفة، سكاي بلا تكرار الوسوم المتداخلة (Set)، وRT بالمرساة تتوقف عند «المصدر» وتطرد السياسة وt.co", () => {
  const kItem = { title: "ثنائية رائعة.. ريال مدريد يسحق سوسيداد برباعية ويقترب من اللقب", summary: "ريال مدريد سوسيداد برباعية", link: "https://www.kooora.com/news/real-madrid-sociedad-123456", sourceName: "كووورة" };
  const kParas = extractArticleParagraphs(koooraHtml, kItem);
  assert.ok(isSufficientBody(kParas), "متن كووورة كافٍ وصالح");
  assert.equal(kParas.length, 12, "12 فقرة حقيقية بالضبط بلا «اقرأ أيضا» ولا «المصدر: وكالات»");
  assert.equal(kParas.join(""), KOOORA_PARAS.join(""));

  const sItem = { title: "رغم النقص العددي.. أستون فيلا يهزم تشيلسي بثنائية", summary: "أحرز أستون فيلا ثنائية في مرمى تشيلسي", link: "https://www.skynewsarabia.com/sport/1912783-villa-chelsea-result", sourceName: "سكاي نيوز عربية" };
  const sParas = extractArticleParagraphs(skyHtml, sItem);
  assert.ok(isSufficientBody(sParas));
  assert.deepEqual(sParas, SKY_PARAS, "كل فقرة في سكاي تظهر مرة واحدة رغم تداخل وسمَي <article>!");

  const rtItem = { title: '8 أهداف في تعادل مثير بين الاتحاد والشباب بدوري "روشن"', summary: "شهدت مباراة الاتحاد والشباب في الدوري السعودي (دوري روشن) مهرجاناً تهديفياً بثمانية أهداف", link: "https://rtarabic.com/sport/1866252-roshn-draw/", sourceName: "RT الرياضة" };
  const rtParas = extractArticleParagraphs(rtHtml, rtItem);
  assert.ok(rtParas.length >= 4, `يجب استخراج 4-5 فقرات RT الحقيقية، وجدنا ${rtParas.length}: ${JSON.stringify(rtParas)}`);
  const rtJoined = rtParas.join(" | ");
  assert.ok(rtJoined.includes("الدوري السعودي"), "بدأ من مرساة الخبر الحقيقي");
  assert.ok(rtJoined.includes("حكم الفيديو") || rtJoined.includes("التسلل"), "يحتوي تفاصيل المباراة الحقيقية من المقال");
  assert.ok(!rtJoined.includes("المصدر"), "لا يذكر المصدر داخل النص");
  assert.ok(!rtJoined.includes("ليفربول") && !rtJoined.includes("أرسنال"), "توقف فوراً عند «المصدر:» فلم يسحب مباريات قديمة!");
  assert.ok(!rtJoined.includes("أوكرانيا") && !rtJoined.includes("غزة") && !rtJoined.includes("إسرائيل"), "طرد البطاقات السياسية!");
  assert.ok(!rtJoined.includes("t.co") && !rtJoined.includes("http"), "تجاهل التغريدات والروابط الخارجية");
});

await test("composeNewsPost المختصر: الأخبار القصيرة كاملة، والطويلة تُختصر لأهم الحقائق في رسالة واحدة فقط بلا حشو ولا متابعة", () => {
  const longItem = {
    title: "ثنائية رائعة.. ريال مدريد يسحق سوسيداد برباعية ويقترب من اللقب",
    link: "https://www.kooora.com/news/real-madrid-sociedad-123456",
    sourceName: "كووورة",
    bucket: "world-results",
    imageUrl: "https://images.kooora.com/full-cover-real.jpg",
    bodyParagraphs: KOOORA_PARAS.concat(Array.from({ length: 35 }, (_, i) => `فقرة إضافية طويلة رقم ${i + 50} لتجاوز حد الكابشن والرسالة الواحدة وإجبار المتسلسلة على العمل بكفاءة عالية وترتيب صحيح لكل فقرة دون قص.`)),
  };
  const p = composeNewsPost(longItem);
  assert.equal(p.disablePreview, true, "معاينة الروابط معطلة دائماً");
  assert.equal(p.imageUrl, longItem.imageUrl, "صورة الخبر الحقيقية محفوظة لتظهر مع الكابشن");

  const capPlain = stripHtmlToPlain(p.caption);
  assert.equal(p.photoExtras.length, 0, "لا توجد رسائل متابعة إطلاقاً في مسار الصورة (الكابشن يحمل الخلاصة كاملة!)");
  assert.equal(p.textExtras.length, 0, "لا توجد رسائل متابعة إطلاقاً في مسار النص!");
  assert.equal((p.extraTexts || []).length, 0, "لا رسائل إضافية خفية للمتابعة");
  assert.ok(capPlain.length <= 940, `الكابشن يحمل كامل التلخيص ومريح جداً <=940 حرفاً (الفعلي ${capPlain.length})`);

  let fullParasIncluded = 0;
  for (const para of longItem.bodyParagraphs) {
    if (capPlain.includes(para)) fullParasIncluded++;
  }
  assert.ok(fullParasIncluded >= 1 && fullParasIncluded <= 4, `اختار أهم الحقائق بدل نسخ مقدمة المتن (${fullParasIncluded} جمل/فقرات فقط من أصل ${longItem.bodyParagraphs.length})`);

  const noImg = composeNewsPost({ ...longItem, imageUrl: "" });
  assert.equal(noImg.disablePreview, true);
  assert.equal(noImg.imageUrl, "");
  assert.equal(stripHtmlToPlain(noImg.text), capPlain, "بدون صورة يصل الخلاصة نفسها في رسالة نصية واحدة تامة");
  assert.ok(stripHtmlToPlain(noImg.text).length <= 940, "رسالة النص البديلة أيضاً خفيفة ومريحة (≤940 حرفاً بدل ~1500–1800 سابقاً)");

  const checkClean = (s) => {
    assert.ok(!s.includes("<a "), "لا توجد وسوم روابط <a> إطلاقاً");
    assert.ok(!s.includes("href="), "لا توجد روابط href");
    assert.ok(!s.includes("http"), "لا توجد روابط خارجية نصية في منشور الخبر");
    assert.ok(!s.includes("المصدر"), "لا تظهر كلمة المصدر");
    assert.ok(!s.includes("كووورة"), "لا يظهر اسم موقع كووورة");
    assert.ok(!s.includes("تفاصيل") && !s.includes("التفاصيل"), "لا تظهر كلمة تفاصيل التي تدل على رابط");
  };
  [p.caption, p.text, ...p.photoExtras, ...p.textExtras].forEach(checkClean);

  // الأخبار القصيرة جداً لا تُحذف منها فقرات — تبقى كاملة كما اتفقنا سابقاً!
  const shortParas = SKY_PARAS.slice(0, 4);
  const sp = composeNewsPost({ title: "أستون فيلا يتغلب على تشيلسي", bucket: "world-football", bodyParagraphs: shortParas });
  const spAll = stripHtmlToPlain(sp.text);
  for (const para of shortParas) assert.ok(spAll.includes(para), "الخبر القصير يحمل كل فقراته كاملة حرفياً");
  assert.equal(sp.textExtras.length, 0);
  assert.equal(sp.photoExtras.length, 0);
});

await test("استخلاص المفيد من مثال خبر الاتحاد الحرفي المرسل من المستخدم: يخرج القرار والموعد والترتيب وتحذير الرومي بلا حشو وفي رسالة واحدة", () => {
  const userExampleParas = [
    "قرر الألماني ينز فيسينج، مدرب فريق الاتحاد، منح لاعبيه إجازة لمدة خمسة أيام، عقب التعادل المثير أمام الشباب بنتيجة 4-4، في المباراة المؤجلة من الجولة التاسعة من دوري روشن السعودي.",
    "ويأتي قرار فيسينج في إطار منح اللاعبين فترة راحة قصيرة بعد مواجهة قوية ومفتوحة، شهدت تقلبات كبيرة في النتيجة، وظهر خلالها الفريقان بقوة هجومية واضحة، مقابل هشاشة دفاعية لافتة لدى الطرفين.",
    'ووفقا لصحيفة " الرياضية " السعودية، تعود تدريبات الاتحاد يوم 27 ديسمبر الجاري، على ملعب النادي في جدة، استعدادا لمواجهة التعاون ضمن الجولة الأخيرة من الدور الأول، على ملعب مدينة الأمير عبد الله الفيصل في جدة.',
    "ويحتل الاتحاد المركز الخامس في ترتيب دوري روشن السعودي برصيد 33 نقطة، مبتعدا بفارق عشر نقاط عن الهلال المتصدر، وهو ما يضع الفريق أمام ضغط كبير في الجولات المقبلة، إذا أراد الحفاظ على حظوظه في المنافسة على اللقب.",
    "من جانبه، وصف عبد الرحمن الرومي، قائد الشباب السابق والدولي المعتزل، مواجهة الكلاسيكو بين فريقه ومضيفه الاتحاد بأنها واحدة من أجمل المباريات التي شهدها دوري المحترفين السعودي خلال المواسم الأخيرة، نظرا للإثارة الكبيرة وعدد الأهداف المسجلة.",
    'وقال الرومي في تصريحات لـ" الرياضية ": "الجميع استمتع بواحدة من أجمل مواجهات دوري روشن، وأدرك أن الشباب كان الأحق بالفوز بنسبة كبيرة، بعد أن ظل متقدما في النتيجة أكثر من مرة، وأظهر إصرارا أكبر على تحقيق الانتصار".',
    "وأضاف قائد الشباب السابق أن الاتحاد لا يبدو قادرا على المنافسة على لقب الدوري بالمستوى الذي ظهر به في هذه المباراة، مشيرا إلى أن الفريق يحتاج إلى معالجة أخطائه الدفاعية، ورفع مستوى الثبات خلال \n\n \n\nالمباريات الكبرى.",
    "أضف Kooora كمصدر مفضل على جوجل للاطلاع على المزيد من تقاريرنا",
  ];
  const originalBodyChars = userExampleParas.slice(0, 7).join(" ").length;
  const withImg = composeNewsPost({
    title: "تعادل مجنون يهز الاتحاد.. إجازة خمسة أيام وتحذير صريح من الرومي",
    bucket: "world-football",
    imageUrl: "https://images.example.com/ittihad.jpg",
    bodyParagraphs: userExampleParas,
  });

  // 1) منشور واحد فقط بلا متابعة لا مع الصورة ولا بدونها
  assert.equal(withImg.photoExtras.length, 0, "لا رسائل متابعة بعد صورة الاتحاد");
  assert.equal(withImg.textExtras.length, 0, "لا رسائل متابعة نصية لخبر الاتحاد");
  const capPlain = stripHtmlToPlain(withImg.caption);
  const textPlain = stripHtmlToPlain(withImg.text);
  assert.equal(textPlain, capPlain, "الكابشن والنص البديل يحملان نفس الملخص القصير الواحد");
  assert.ok(capPlain.length <= 840, `الخلاصة كاملة بترويستها وعنوانها <=840 حرفاً بدل ~1500 حرفاً (الفعلي ${capPlain.length})`);
  const bodyOnly = stripHtmlToPlain(withImg.text.split("</b>")[1] || "").trim();
  assert.ok(bodyOnly.length < originalBodyChars * 0.5, `متن الخلاصة أقل من نصف المتن الأصلي حرفياً (من ${originalBodyChars} حرف متن إلى ${bodyOnly.length} حرف متن فقط)`);
  assert.ok(!capPlain.includes("http") && !capPlain.includes("<a "), "لا روابط ولا وسوم روابط");

  // 2) المعلومات المفيدة محفوظة من الخبر
  for (const must of ["خمسة أيام", "فيسينج", "4-4", "27 ديسمبر", "التعاون", "33", "الهلال", "الرومي"]) {
    assert.ok(capPlain.includes(must), `المعلومة المفيدة «${must}» موجودة في الخلاصة`);
  }
  assert.ok(capPlain.includes("أخطائه الدفاعية") || capPlain.includes("الأحق بالفوز"), "رأي/تحذير الرومي الجوهري محفوظ");

  // 3) الحشو والتكرار والروتوش غير موجودة إطلاقاً
  for (const fluff of [
    "في إطار منح اللاعبين فترة راحة",
    "تقلبات كبيرة في النتيجة",
    "هشاشة دفاعية لافتة",
    "واحدة من أجمل",
    "نظرا للإثارة الكبيرة",
    "صحيفة",
    "المصدر",
    "أضف",
    "كووورة",
    "ضغط كبير في الجولات المقبلة",
  ]) {
    assert.ok(!capPlain.includes(fluff), `الحشو/التكرار «${fluff}» استُبعد من الخلاصة`);
  }

  // 4) لا تشظي للجمل بين السطور
  assert.ok(!/\n\s*\n\s*المباريات الكبرى/.test(textPlain), "عبارة «المباريات الكبرى» لم تنفصل عن «خلال» في سطر منفصل");
  if (textPlain.includes("المباريات الكبرى")) assert.ok(textPlain.includes("خلال المباريات الكبرى."), "عبارة الثبات خلال المباريات الكبرى كاملة ومتصلة ومنتهية بنقطة");
  for (const seg of textPlain.split(/\n+/).map((x) => x.trim()).filter((x) => x.includes("،"))) {
    assert.ok(/[.!؟"»]$/.test(seg), `الفقرة الخبرية منتهية بعلامة جملة تامة: «${seg.slice(-40)}»`);
  }

  // 5) لا تختلق أي رقم جديد غير وارد في المتن الأصلي
  const origNums = new Set((userExampleParas.join(" ").match(/\d+/g) || []));
  const outNums = textPlain.match(/\d+/g) || [];
  for (const n of outNums) assert.ok(origNums.has(n), `الرقم ${n} وارد حرفياً في المتن الأصلي ولم يُختلق`);

  // نفس الضبط عند تمرير النص كفقرة عملاقة واحدة (حالة النسخ من الشاشة)
  const oneBlob = userExampleParas.slice(0, 7).join(" ");
  const blobPost = composeNewsPost({ title: "تعادل مجنون يهز الاتحاد.. إجازة خمسة أيام وتحذير صريح من الرومي", bucket: "world-football", bodyParagraphs: [oneBlob] });
  assert.equal(blobPost.photoExtras.length, 0);
  assert.ok(stripHtmlToPlain(blobPost.text).length <= 860);
});

await test("تلخيص الفقرة العملاقة بجمل مختلفة يكون عند نهايات الجمل فقط (لا قصّ نصف جملة ولا تكرار لنفس الفكرة)", () => {
  const sentences = [
    "قرر المدرب الأرجنتيني ريستوا لاعبي الفريق الأول من الضغط الكبير ومنحهم يومين من الراحة في نهاية هذا الأسبوع.",
    "فاز الفريق اللندني على ضيفه بنتيجة 3-1 في مباراة قمة الجولة الحادية عشرة من الدوري الإنجليزي الممتاز على ملعبه الخاص.",
    "سجل المهاجم البرازيلي هدفين متتاليين في الدقيقة 12 وفي الدقيقة 54 ليرفع رصيده الشخصي إلى 14 هدفاً هذا الموسم.",
    "أعلن النادي عن غياب صانع الألعاب الأساسي لمدة أربعة أسابيع بسبب إصابة عضلية تعرض لها خلال مران يوم الأمس.",
    "تعود التدريبات الجماعية إلى الملعب الفرعي يوم الجمعة القادم استعداداً لمواجهة المتصدر في ديربي العاصمة الساخن.",
    "يحتل الفريق المركز الثاني في جدول الترتيب العام برصيد 24 نقطة وبفارق 3 نقاط فقط عن المتصدر المتسابق على الصدارة.",
    "كشف مدرب حراس المرمى عن تعاقد إدارة النادي مع حارس أجنبي جديد بقيمة 18 مليون يورو قادماً من الدوري الفرنسي.",
    "شدد قائد الفريق المعتزل على ضرورة تصحيح التمركز الدفاعي سريعاً لأن الأخطاء الفردية أهدأت حظوظ المنافسة على اللقب.",
    "ألغى حكم الفيديو هدفاً ثالثاً للفريق المضيف بداعي التسلل بعد مراجعة دقيقة استمرت لأربع دقائق كاملة على أرض الملعب.",
    "أكمل الضيوف ربع الساعة الأخير من اللقاء بعشرة لاعبين بعد حصول مدافعهم على بطاقة حمراء مباشرة بسبب التدخل العنيف.",
  ];
  const giantPara = sentences.join(" ");
  const p = composeNewsPost({ title: "تقرير مطوّل عن المباراة الكبيرة بين الفريقين", bodyParagraphs: [giantPara, "فقرة ختامية قصيرة إضافية تشرح الخلفية."], imageUrl: "https://images.example.com/a.jpg" });
  const plainAll = [stripHtmlToPlain(p.caption)].join("\n");
  assert.equal(p.photoExtras.length, 0, "الفقرات العملاقة تُلخص في كابشن واحد بلا متابعة");
  let shownCount = 0;
  for (const sent of sentences) {
    const token = sent.slice(0, 18);
    if (plainAll.includes(token)) {
      shownCount++;
      assert.ok(plainAll.includes(sent), `الجملة التي ظهرت ظهرت كاملة حتى نقطتها الأخيرة ولم تُقصّ من وسطها: ${sent}`);
    }
  }
  assert.ok(shownCount >= 2, `اختار عدة جمل حقائق كاملة من الفقرة العملاقة (${shownCount})`);
});

await test("تصريحات اللاعبين الحقيقية فقط: تقبل الجمل الطويلة بين «» أو \" مع فعل القول وتطرد الألقاب القصيرة", () => {
  const sts = extractStatementsFromParagraphs(KOOORA_PARAS, { canonicalLink: "https://www.kooora.com/x" });
  assert.equal(sts.length, 1, "تُلتقط الفقرة الوحيدة التي فيها تصريح حقيقي كامل");
  assert.ok(sts[0].text.includes("كيليان مبابي") && sts[0].text.includes("نحن نلعب كفريق واحد"));

  const fakeNick = ['دخل فريق برشلونة في ما يسميه البعض «الليلة الكبرى» أمام منافسه في الليغا بعد سلسلة نتائج رائعة للفريق.'];
  assert.equal(extractStatementsFromParagraphs(fakeNick).length, 0, "لقب قصير بين «» ليس تصريحاً ولا يُنشر كتصريح!");
});

await test("محاكاة fetch كاملة (أخبار RSS + صفحات HTML + Telegram): الخبر ينشر كاملاً داخل القناة حتى مع فشل كابشن الصورة وبلا روابط المصادر", async () => {
  const rssItems = [
    {
      guid: "k1",
      title: "ثنائية رائعة.. ريال مدريد يسحق سوسيداد برباعية ويقترب من اللقب",
      link: "https://www.kooora.com/news/real-madrid-sociedad-123456",
      canonicalLink: "https://www.kooora.com/news/real-madrid-sociedad-123456",
      summary: "قدم ريال مدريد أداءً قوياً",
      imageUrl: "https://images.kooora.com/full-cover-real.jpg",
      timestamp: NOW - 3600 * 1000,
      sourceName: "كووورة",
      bucket: "world-results",
      priority: 160,
      scope: "world",
      categories: [],
    },
    {
      guid: "s1",
      title: "رغم النقص العددي.. أستون فيلا يهزم تشيلسي بثنائية",
      link: "https://www.skynewsarabia.com/sport/1912783-villa-chelsea-result",
      canonicalLink: "https://www.skynewsarabia.com/sport/1912783-villa-chelsea-result",
      summary: "أحرز أستون فيلا ثنائية في مرمى تشيلسي في الدوري الإنجليزي الممتاز",
      imageUrl: "https://www.skynewsarabia.com/asset/images/villa-chelsea.jpg",
      timestamp: NOW - 1800 * 1000,
      sourceName: "سكاي نيوز عربية",
      bucket: "world-results",
      priority: 160,
      scope: "world",
      categories: [],
    },
    {
      guid: "f24",
      title: "بايرن ميونخ يسحق بوروسيا دورتموند برباعية في قمة البوندسليغا",
      link: "https://www.france24.com/ar/sport/20261222-bayern-bvb",
      canonicalLink: "https://www.france24.com/ar/sport/20261222-bayern-bvb",
      summary: "بايرن ميونخ يفوز برباعية على دورتموند في الدوري الألماني",
      imageUrl: "",
      timestamp: NOW - 900 * 1000,
      sourceName: "فرانس24",
      bucket: "world-results",
      priority: 160,
      scope: "world",
      categories: [],
    },
    {
      guid: "rt1",
      title: RT_TITLE,
      link: "https://rtarabic.com/sport/1866252-roshn-draw/",
      canonicalLink: "https://rtarabic.com/sport/1866252-roshn-draw/",
      summary: "شهدت مباراة الاتحاد والشباب في الدوري السعودي (دوري روشن) مهرجاناً تهديفياً بثمانية أهداف",
      imageUrl: "https://rtarabic.test/images/saudi-league-match.jpg",
      timestamp: NOW - 3300 * 1000,
      sourceName: "RT الرياضة",
      bucket: "world-results",
      priority: 150,
      scope: "world",
      categories: [],
    },
  ];

  const pages = {
    "https://www.kooora.com/news/real-madrid-sociedad-123456": koooraHtml,
    "https://www.skynewsarabia.com/sport/1912783-villa-chelsea-result": skyHtml,
    "https://rtarabic.com/sport/1866252-roshn-draw/": rtHtml,
  };

  const calls = [];
  const deliveredCalls = []; // الرسائل التي أرجعت لها تيليجرام ok:true فعلياً (بخلاف محاولة sendPhoto الفاشلة 400)
  let nextMsgId = 1000;
  const origFetch = globalThis.fetch;
  const origToken = process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_BOT_TOKEN = "123456:FAKE_TOKEN_OFFLINE";

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("site.api.espn.com")) {
      return mockResp(200, { events: [] }); // لا مباريات حية في هذا الاختبار الخاص بالأخبار
    }
    if (u.includes("api.telegram.org")) {
      const body = JSON.parse(String(init?.body || "{}"));
      const method = u.split("/").pop();
      calls.push({ method, body });
      if (method === "sendPhoto" && String(body.photo || "").includes("villa-chelsea")) {
        return mockResp(400, { ok: false, description: "Bad Request: failed to get HTTP URL content" });
      }
      deliveredCalls.push({ method, body });
      return mockResp(200, { ok: true, result: { message_id: nextMsgId++ } });
    }
    if (pages[u]) return mockResp(200, pages[u]);
    if (u.includes("france24.com")) return mockResp(403, "<html>Access Denied 403</html>");
    return mockResp(404, "<html>404</html>");
  };

  try {
    const stateFile = path.join(tmpRoot, "news-full-state.json");
    const r1 = await runAutopost({
      mode: "news",
      maxNews: 3,
      newsGapMs: 0,
      nowMs: NOW,
      stateFile,
      rssItems,
      fetchBodies: true,
      includeStatements: true,
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.newsCount, 3, `يجب نشر 3 أخبار لها متون حقيقية متاحة، نُشر ${r1.newsCount}: ${JSON.stringify(r1.items.map(i => i.title))}`);

    // الأخبار الثلاثة المنشورة هي كووورة وسكاي وRT (فرانس24 403 تجُبّت ولم تُرسل كرابط ولم يُخترع لها متن!)
    const sentTitlesJoined = r1.newsItems.map((i) => i.title).join(" || ");
    assert.ok(sentTitlesJoined.includes("ريال مدريد") && sentTitlesJoined.includes("أستون فيلا") && sentTitlesJoined.includes("الاتحاد والشباب"), `الأخبار الصحيحة هي المنشورة: ${sentTitlesJoined}`);
    assert.ok(!sentTitlesJoined.includes("بايرن ميونخ"), "خبر فرانس24 المحظور 403 لم يُنشر كعنوان بلا متن!");

    // فحص كل رسالة أُرسلت لتيليجرام عبر fetch المحاكى:
    for (const c of calls) {
      const txtOrCap = c.body.caption !== undefined ? c.body.caption : c.body.text;
      if (txtOrCap !== undefined) {
        assert.ok(!String(txtOrCap).includes("اقرأ التفاصيل"), "ممنوع ظهور اقرأ التفاصيل");
        assert.ok(!String(txtOrCap).includes("المصدر:"), "ممنوع ظهور سطر المصدر:");
        assert.ok(!String(txtOrCap).includes("rtarabic") && !String(txtOrCap).includes("kooora.com/news") && !String(txtOrCap).includes("france24.com"), "ممنوع ظهور روابط المواقع المصدر في النص");
        assert.ok(!String(txtOrCap).includes("<a "), "لا توجد وسوم روابط نصية");
        assert.ok(stripHtmlToPlain(txtOrCap).length <= 4096, "النص المرئي لكل رسالة ≤ 4096 حرفاً");
        if (c.method === "sendPhoto") {
          assert.ok(stripHtmlToPlain(txtOrCap).length <= 1024, "الكابشن المرئي ≤ 1024");
        }
      }
      if (c.method === "sendMessage") {
        assert.equal(c.body.link_preview_options?.is_disabled, true, "معاينة الروابط معطلة دائماً (is_disabled: true)");
      }
      assert.equal(c.body.chat_id, DEFAULT_CHAT_ID);
    }

    // نتحقق أن متن خبر ريال مدريد كُتب فعلاً داخل رسائل تيليجرام (بما فيها الفقرات الأخيرة وليس مجرد العنوان أو الملخص)!
    const allSentText = calls.map((c) => stripHtmlToPlain(c.body.caption ?? c.body.text ?? "")).join("\n");
    assert.ok(allSentText.includes(KOOORA_PARAS[0]) && allSentText.includes("نحن نلعب كفريق واحد متكامل"), "المفيد الحقيقي من متن خبر ريال مدريد (البداية وحقيقة تصريح مبابي) مكتوب داخل القناة بلا فقرات حشو");
    assert.ok(allSentText.includes("أحرز فريق أستون فيلا") && allSentText.includes("ثنائية نظيفة"), "حقيقة فوز أستون فيلا بثنائية نظيفة من متن سكاي وصلت للقناة");
    assert.ok(!allSentText.includes(SKY_PARAS[5]), "فقرة الحضور الجماهيري الحشوية في آخر خبر سكاي استُبعدت لصالح الحقائق الكروية!");
    assert.ok(allSentText.includes("الطرد") || allSentText.includes("العشرة لاعبين") || allSentText.includes("عشرة لاعبين"), "تفاصيل خبر RT الحقيقية من المقال مكتوبة داخل القناة!");

    // تحقق منشور واحد لكل خبر بلا متابعة على الرسائل المُسلّمة فعلياً (حتى خبر سكاي الذي فشلت صورته نُشر بنص واحد):
    const allMsgPayloads = deliveredCalls
      .filter((c) => c.method === "sendPhoto" || c.method === "sendMessage")
      .map((c) => ({ method: c.method, plain: stripHtmlToPlain(c.body.caption !== undefined ? c.body.caption : c.body.text || "") }));
    const newsPayloads = allMsgPayloads.filter((x) => !x.plain.includes("🎙️ تصريحات اللاعبين والمدربين"));
    assert.equal(newsPayloads.length, 3, `الأخبار الثلاثة سُلّمت في 3 رسائل فقط (رسالة واحدة لكل خبر بلا أي متابعة)، الفعلي=${newsPayloads.length}: ${JSON.stringify(newsPayloads.map(n => n.plain.length))}`);
    for (const np of newsPayloads) {
      assert.ok(np.plain.length <= 940, `كل رسالة خبر منفردة قصيرة ومريحة ≤940 حرفاً (الفعلي ${np.plain.length})`);
    }

    // ذاكرة التكرار: جولة ثانية فوراً لا تُرسل الأخبار نفسها!
    const beforeCount = calls.length;
    const r2 = await runAutopost({ mode: "news", maxNews: 3, nowMs: NOW + 60000, stateFile, rssItems, fetchBodies: true });
    assert.equal(r2.newsCount, 0, "لا تكرار للأخبار التي نشرت بالمتن الكامل");
    assert.equal(calls.length, beforeCount, "صفر رسائل مكررة في الجولة الثانية!");
  } finally {
    globalThis.fetch = origFetch;
    process.env.TELEGRAM_BOT_TOKEN = FAKE_TOKEN;
  }
});

await test("تصريحات اللاعبين من المقالات تُنشر داخل القناة بمحتواها الحقيقي ولا تتكرر في الجولات التالية", async () => {
  const itemWithQuote = {
    guid: "q1",
    title: "مبابي يشيد بجماهير ريال مدريد ويؤكد طموح الفريق في دوري الأبطال",
    link: "https://www.kooora.com/news/mbappe-quotes-test",
    canonicalLink: "https://www.kooora.com/news/mbappe-quotes-test",
    summary: "تصريحات نجم الكرة العالمية",
    timestamp: NOW - 1800 * 1000,
    bucket: "world-football",
    priority: 140,
    scope: "world",
    bodyParagraphs: KOOORA_PARAS.slice(0, 6),
  };

  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ method: String(url).split("/").pop(), body });
    return mockResp(200, { ok: true, result: { message_id: calls.length + 50 } });
  };
  try {
    const stateFile = path.join(tmpRoot, "quotes-state.json");
    const r1 = await runAutopost({ mode: "news", maxNews: 1, newsGapMs: 0, nowMs: NOW, stateFile, rssItems: [itemWithQuote] });
    assert.equal(r1.newsCount, 1);
    assert.ok(r1.statementsCount === 1 || calls.some((c) => String(c.body.text).includes("🎙️ تصريحات اللاعبين والمدربين")));
    const quoteMsg = calls.find((c) => String(c.body.text).includes("🎙️ تصريحات اللاعبين والمدربين"));
    assert.ok(quoteMsg, "رسالة التصريحات أُرسلت فعلياً");
    assert.ok(quoteMsg.body.text.includes("نحن نلعب كفريق واحد متكامل"), "نص التصريح الحرفي من المقال موجود");

    // جولة ثانية لا تعيد نشر نفس التصريح!
    const st = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    assert.ok(Object.keys(st.quotes).length >= 1, "حُفظ مفتاح التصريح في الذاكرة بعد نجاح الإرسال");
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test("--no-statements (includeStatements=false) ينشر متن الخبر الكامل كما هو دون إرسال اقتباس مفرد مكرر", async () => {
  const itemWithQuote = {
    guid: "q-no-st",
    title: "مبابي يشيد بجماهير ريال مدريد ويؤكد طموح الفريق في دوري الأبطال",
    link: "https://www.kooora.com/news/mbappe-no-statements-test",
    canonicalLink: "https://www.kooora.com/news/mbappe-no-statements-test",
    summary: "تصريحات نجم الكرة العالمية",
    timestamp: NOW - 1800 * 1000,
    bucket: "world-football",
    priority: 140,
    scope: "world",
    bodyParagraphs: KOOORA_PARAS.slice(0, 6),
  };
  const texts = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.toString().includes("sendMessage")) texts.push(String(body.text || ""));
    return mockResp(200, { ok: true, result: { message_id: texts.length + 700 } });
  };
  try {
    const stateFile = path.join(tmpRoot, "no-statements-state.json");
    const r = await runAutopost({ mode: "news", maxNews: 1, includeStatements: false, newsGapMs: 0, nowMs: NOW, stateFile, rssItems: [itemWithQuote] });
    assert.equal(r.newsCount, 1, "الخبر الكامل نُشر");
    assert.equal(r.statementsCount, 0, "لم يُرسل بلوك التصريح المنفرد المكرر");
    assert.ok(texts.length > 0, "أُرسلت رسائل المتن الكامل");
    assert.ok(texts.join("\n").includes("نحن نلعب كفريق واحد متكامل"), "التصريح موجود حرفياً داخل متن الخبر الكامل!");
    assert.ok(!texts.some((t) => t.includes("🎙️ تصريحات اللاعبين والمدربين")), "لا توجد رسالة اقتباس منفردة ناقصة السياق");
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test("الأخبار الجزائرية الحقيقية تبقى مقبولة بتوازن بعد الأخبار العالمية ولا تتصدر الدفعة", async () => {
  const fixtureDir = path.join(tmpRoot, "fixtures-local-order");
  fs.mkdirSync(fixtureDir, { recursive: true });
  const map = { 1: worldXml, 2: skyXml, 3: rtXml, 4: franceXml, 5: ennaharXml, 6: echoroukXml };
  for (const [k, xml] of Object.entries(map)) fs.writeFileSync(path.join(fixtureDir, `feed-${k}.xml`), xml, "utf8");

  const fetched = await fetchAllRssItems(RSS_SOURCES, { fixtureDir });
  assert.ok(fetched.length > 5);
  assert.ok(RSS_SOURCES.length === 6);

  const raw = [
    ...parseRssFeed(worldXml, "كووورة"),
    ...parseRssFeed(skyXml, "سكاي نيوز عربية"),
    ...parseRssFeed(rtXml, "RT الرياضة"),
    ...parseRssFeed(franceXml, "فرانس24"),
    ...parseRssFeed(ennaharXml, "النهار أونلاين"),
    ...parseRssFeed(echoroukXml, "الشروق أونلاين"),
  ];
  const st = defaultState();
  const list = getEligibleNews(raw, st, NOW);
  const firstLocalIdx = list.findIndex((i) => i.bucket === "algeria-league");
  const lastWorldIdx = list.reduce((acc, it, idx) => (it.scope === "world" ? idx : acc), -1);
  assert.ok(firstLocalIdx === -1 || firstLocalIdx > lastWorldIdx, "العالمي أولاً ثم المحلي بنبضات متوازنة");
});

await test("النصائح ومقالات الموقع لا تدخل الجدولة المستمرة وتبقى أوضاعها اليدوية سليمة", async () => {
  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ method: String(url).split("/").pop(), body });
    return mockResp(200, { ok: true, result: { message_id: calls.length } });
  };
  try {
    const stateFile = path.join(tmpRoot, "manual-state.json");
    const rTip = await runAutopost({ mode: "tip", nowMs: NOW, stateFile });
    assert.equal(rTip.ok, true);
    assert.equal(rTip.type, "tip");

    const rArt = await runAutopost({ articleSlug: "football-formations-simple-guide", nowMs: NOW, stateFile });
    assert.equal(rArt.ok, true);
    assert.ok(rArt.title.includes("4-3-3") || rArt.title.includes("الخطط"));

    // dry-run لا يكتب الذاكرة ولا يتصل بتيليجرام
    const before = fs.readFileSync(stateFile, "utf8");
    const callsBefore = calls.length;
    const dryItems = [
      { title: "ريال مدريد يفوز على برشلونة", summary: "ريال مدريد وبرشلونة في الليغا بمباراة مثيرة", link: "https://www.kooora.com/dry1", canonicalLink: "https://www.kooora.com/dry1", timestamp: NOW - 100000, imageUrl: "", categories: [] },
    ];
    const rDry = await runAutopost({ mode: "auto", maxNews: 1, nowMs: NOW + 60000, stateFile, dryRun: true, rssItems: dryItems });
    assert.equal(rDry.newsCount, 1);
    assert.equal(fs.readFileSync(stateFile, "utf8"), before, "dry-run لا يعدل ملف الذاكرة");
    assert.equal(calls.length, callsBefore, "dry-run لا يرسل لـ Telegram");
  } finally {
    globalThis.fetch = origFetch;
  }
});

/* ═════════════ اختبارات التشكيلات والمباريات الحية عبر fetch محاكى لـ ESPN ═════════════ */

function makeRosterEntry(name, posAbbr, starter = true, idx = 0) {
  return {
    starter,
    athlete: { id: `ath-${idx}`, displayName: name },
    position: { name: posAbbr, abbreviation: posAbbr },
    jersey: String(idx + 1),
  };
}

// أسماء لاعبين محققة الترجمة بالقاموس مباشرة:
const REAL_HOME_11 = [
  ["André Onana", "G"],
  ["Luke Shaw", "LB"],
  ["Lisandro Martínez", "CD-L"],
  ["Harry Maguire", "CD-R"],
  ["Diogo Dalot", "RB"],
  ["Bruno Fernandes", "DM"],
  ["Kobbie Mainoo", "CM"],
  ["Mason Mount", "CM-R"],
  ["Marcus Rashford", "LF"],
  ["Matheus Cunha", "F"],
  ["Antony", "RF"],
];
const REAL_AWAY_11 = [
  ["Berke Özer", "G"],
  ["Jordan Teze", "RB"],
  ["Eric Dier", "CD-L"],
  ["Denis Zakaria", "CD-R"],
  ["Calvin Verdonk", "LB"],
  ["Nabil Bentaleb", "DM"],
  ["Hákon Haraldsson", "CM"],
  ["Lamine Camara", "AM"],
  ["Edan Diop", "LM"],
  ["Ayase Ueda", "CF-L"],
  ["Folarin Balogun", "CF-R"],
];

function makeScoreboardEvent(id, slugHome, slugAway, state, kickoffIso, homeScore = 0, awayScore = 0) {
  return {
    id: String(id),
    date: kickoffIso,
    status: {
      displayClock: state === "pre" ? "0:00" : "45'",
      type: { state, shortDetail: state === "pre" ? "مجدولة" : state === "in" ? "جارية" : "FT", detail: "" },
    },
    competitions: [
      {
        competitors: [
          { homeAway: "home", id: `${id}-H`, score: String(homeScore), team: { id: `${id}-H`, displayName: slugHome, shortDisplayName: slugHome } },
          { homeAway: "away", id: `${id}-A`, score: String(awayScore), team: { id: `${id}-A`, displayName: slugAway, shortDisplayName: slugAway } },
        ],
      },
    ],
  };
}

await test("قاموس اللاعبين والفرق بالعربية يترجم الأساسيين بلا أي حروف إنجليزية متبقية", () => {
  for (const [n] of [...REAL_HOME_11, ...REAL_AWAY_11]) {
    const ar = arabicPlayerName(n);
    assert.ok(!/[A-Za-z]/.test(ar), `اسم اللاعب ${n} ترجم لكن بقي فيه إنجليزي: ${ar}`);
  }
  assert.equal(arabicTeamName("Manchester United"), "مانشستر يونايتد");
  assert.equal(arabicTeamName("Lille"), "ليل");
  assert.equal(arabicTeamName("PSG"), "باريس سان جيرمان");
});

await test("التشكيلات: لا تُنشر قبل اكتمال 11 لكل فريق، وتُنشر مرة واحدة فقط قبل الانطلاق بالعربية مع الخطة أو بدونها", async () => {
  const calls = [];
  const stateFile = path.join(tmpRoot, "lineups-state.json");
  let homeCount = 11;
  let matchState = "pre";
  let formation = "4-2-3-1";

  const kickoffIso = new Date(NOW + 55 * 60 * 1000).toISOString(); // بعد 55 دقيقة من الآن

  const summary = () => {
    const homeArr = REAL_HOME_11.map(([n, p], i) => makeRosterEntry(n, p, i < homeCount, i));
    const awayArr = REAL_AWAY_11.map(([n, p], i) => makeRosterEntry(n, p, true, i + 50));
    const bench = [makeRosterEntry("Yassine Bounou", "G", false, 900)];
    return {
      header: {
        competitions: [
          {
            status: { type: { state: matchState } },
            competitors: [
              { homeAway: "home", team: { id: "L1-H", displayName: "Manchester United" } },
              { homeAway: "away", team: { id: "L1-A", displayName: "Lille" } },
            ],
          },
        ],
      },
      rosters: [
        // كما في probe4: homeAway حقل خارجي على كائن rosters (وليس داخل team)
        { homeAway: "home", team: { id: "L1-H", displayName: "Manchester United" }, ...(formation ? { formation } : {}), roster: [...homeArr, ...bench] },
        { homeAway: "away", team: { id: "L1-A", displayName: "Lille" }, ...(formation ? { formation: "4-3-3" } : {}), roster: awayArr },
      ],
    };
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("site.api.espn.com")) {
      if (u.includes("summary?event=")) {
        assert.match(u, /\/soccer\/[a-z0-9.]+\/summary\?event=/, "summary يُجلب من مسار البطولة /{slug}/summary?event= كما في الفحص!");
        return mockResp(200, summary());
      }
      assert.ok(u.includes("dates="), "scoreboard يُجلب عبر dates=YYYYMMDD فقط");
      assert.ok(!u.includes("limit="), "لا نرسل limit ليوم محدد");
      assert.match(u, /dates=\d{8}(?:$|&)/, "dates هو يوم واحد YYYYMMDD وليس نطاقاً (النطاق يرجع 400)");
      return mockResp(200, {
        events: u.includes("eng.1")
          ? [makeScoreboardEvent("L1", "Manchester United", "Lille", matchState, kickoffIso)]
          : [],
      });
    }
    const body = JSON.parse(String(init?.body || "{}"));
    const method = u.split("/").pop();
    calls.push({ method, body });
    return mockResp(200, { ok: true, result: { message_id: 5000 + calls.length } });
  };

  try {
    // الجولة 1: homeCount = 9 (لم يكتمل 11 أساسياً بعد) — يجب ألا تُنشر أي تشكيلة!
    homeCount = 9;
    const r1 = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW, stateFile });
    assert.equal(r1.lineupsCount, 0, "لم تكتمل 11 أساسياً فلا تشكيلة!");
    assert.equal(calls.filter((c) => String(c.body.text || "").includes("التشكيلة الأساسية")).length, 0);

    // الجولة 2: أُعلنت التشكيلة الكاملة (11 أساسياً لكل فريق) وما زالت pre — تُنشر مرة واحدة!
    homeCount = 11;
    const r2 = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW + 5 * 60 * 1000, stateFile });
    assert.equal(r2.lineupsCount, 1, "تُنشر التشكيلة فور توفر 11+11 وهي ما زالت pre");
    const luMsgs = calls.filter((c) => String(c.body.text || "").includes("التشكيلة الأساسية الرسمية"));
    assert.equal(luMsgs.length, 1, "رسالة تشكيلة واحدة فقط");
    const luText = stripHtmlToPlain(luMsgs[0].body.text);
    assert.ok(luText.includes("مانشستر يونايتد") && luText.includes("ليل"), "أسماء الفريقين مترجمة للعربية");
    assert.ok(luText.includes("الدوري الإنجليزي الممتاز"), "اسم البطولة بالعربية");
    assert.ok(luText.includes("بتوقيت الجزائر"), "توقيت الجزائر موجود");
    assert.ok(luText.includes("خطة 4-2-3-1"), "خطة اللعب مذكورة عند توفرها");
    assert.ok(luText.includes("🧤 الحارس") && luText.includes("🛡️ الدفاع") && luText.includes("⚙️ الوسط") && luText.includes("🎯 الهجوم"), "المراكز مقسمة بالعربية!");
    for (const [n] of REAL_HOME_11) assert.ok(luText.includes(arabicPlayerName(n)), `الأساسي ${n} موجود في التشكيلة`);
    for (const [n] of REAL_AWAY_11) assert.ok(luText.includes(arabicPlayerName(n)), `الأساسي ${n} موجود في تشكيلة الضيف`);
    assert.ok(!luText.includes("ياسين بونو"), "البديل (starter=false) لا يظهر في التشكيلة الأساسية!");
    assert.equal(luMsgs[0].body.link_preview_options?.is_disabled, true);

    // الجولة 3: الذاكرة تحفظها فلا تتكرر
    const r3 = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW + 10 * 60 * 1000, stateFile });
    assert.equal(r3.lineupsCount, 0, "لا تُنشر نفس التشكيلة مرتين!");
    assert.equal(calls.filter((c) => String(c.body.text || "").includes("التشكيلة الأساسية")).length, 1);
    const st = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    assert.ok(st.lineups["L1"], "lineups[eventId] محفوظ في الذاكرة");

    // حالة غياب formation: لا نكتب «خطة (null)» بل نحذف السطر نهائياً
    const stFreshPath = path.join(tmpRoot, "lineups-noform-state.json");
    formation = "";
    const rNoF = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW + 11 * 60 * 1000, stateFile: stFreshPath });
    assert.equal(rNoF.lineupsCount, 1);
    const lastLu = calls.filter((c) => String(c.body.text || "").includes("التشكيلة الأساسية الرسمية")).pop();
    assert.ok(!stripHtmlToPlain(lastLu.body.text).includes("خطة"), "سطر الخطة يُحذف نهائياً عند غياب formation");

    // إن انطلقت المباراة قبل إعلان التشكيلة (in) فلا ننشر تشكيلة قبل المباراة بشكل متأخر!
    formation = "4-2-3-1";
    matchState = "in";
    const stLatePath = path.join(tmpRoot, "lineups-late-state.json");
    const rLate = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW + 12 * 60 * 1000, stateFile: stLatePath });
    assert.equal(rLate.lineupsCount, 0, "التشكيلات pre فقط ولا تُنشر للمباريات in كتشكيلة قبل المباراة");
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test("المباريات الجارية (in): الأهداف والمسجلون والدقائق والعكسي والطرد والتسلل وVAR الملغي بلا تكرار عبر الجولات ومع صافرة النهاية", async () => {
  const calls = [];
  const stateFile = path.join(tmpRoot, "live-state.json");
  const kickoffMs = NOW - 4 * 60 * 1000; // انطلقت قبل 4 دقائق فقط
  let matchState = "in";
  let homeScore = 1;
  let awayScore = 0;
  let summaryObj = {};

  const makeSummary = () => ({
    header: {
      competitions: [
        {
          status: { type: { state: matchState } },
          competitors: [
            { homeAway: "home", team: { displayName: "Brighton & Hove Albion", id: "BHA" }, score: String(homeScore) },
            { homeAway: "away", team: { displayName: "Chelsea", id: "CHE" }, score: String(awayScore) },
          ],
        },
      ],
    },
    keyEvents: summaryObj.keyEvents || [],
    commentary: summaryObj.commentary || [],
    rosters: [],
  });

  // أحداث الدفعة الأولى (قبل أول مراقبة عند الدقيقة 4)
  summaryObj = {
    keyEvents: [
      {
        // بيانات حقيقية من probe: Goal - Header مع participants[0]=المسجل وparticipants[1]=صانع الهدف وذيل VAR Review للهدف المؤكد
        type: { id: "137", text: "Goal - Header", type: "goal---header" },
        clock: { value: 240, displayValue: "4'" },
        team: { id: "BHA", displayName: "Brighton & Hove Albion" },
        scoringPlay: true,
        participants: [{ athlete: { id: "1", displayName: "Danny Welbeck" } }, { athlete: { id: "2", displayName: "Johan Manzambi" } }],
        text: "Goal! Brighton and Hove Albion 1, Chelsea 0. Danny Welbeck header. Assisted by Johan Manzambi following a fast break.Goal confirmed following VAR Review.",
      },
    ],
    commentary: [],
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("site.api.espn.com")) {
      if (u.includes("summary?event=")) return mockResp(200, makeSummary());
      return mockResp(200, {
        events: u.includes("eng.1")
          ? [makeScoreboardEvent("M601", "Brighton & Hove Albion", "Chelsea", matchState, new Date(kickoffMs).toISOString(), homeScore, awayScore)]
          : [],
      });
    }
    const body = JSON.parse(String(init?.body || "{}"));
    const method = u.split("/").pop();
    calls.push({ method, body });
    return mockResp(200, { ok: true, result: { message_id: 8000 + calls.length } });
  };

  try {
    // الجولة 1: انطلاق + أول هدف مع المسجل والدقيقة والنتيجة
    const r1 = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW, stateFile });
    assert.ok(r1.liveCount >= 2, "نُشر تنبيه الانطلاق وتنبيه الهدف الأول");
    const all1 = calls.map((c) => stripHtmlToPlain(c.body.text || "")).join("\n");
    assert.ok(all1.includes("برايتون") && all1.includes("تشيلسي"), "أسماء الفريقين بالعربية في النص");
    assert.ok(all1.includes("داني ويلبيك") && all1.includes("4'"), "اسم المسجل بالعربية ودقيقته موجودان");
    assert.ok(all1.includes("يوهان مانزامبي"), "اسم صانع الهدف (صناعة الهدف) بالعربية موجود ولم يُختلق ولا تسرب إنجليزي");

    // الجولة 2: أحداث جديدة في الـ10 دقائق التالية (هدف عكسي + طرد بصفراء ثانية + بطاقة صفراء + تسلل + هدف ملغي بالـVAR بزوج سطور)
    homeScore = 2;
    awayScore = 1;
    summaryObj.keyEvents.push(
      {
        // مطابق تماماً لنموذج probe6 الحقيقي: ev.team هو الفريق المستفيد (Brighton)، بينما اللاعب Nathan Zohoré من Chelsea!
        type: { id: "97", text: "Own Goal", type: "own-goal" },
        clock: { value: 690, displayValue: "12'" },
        team: { id: "BHA", displayName: "Brighton & Hove Albion" },
        scoringPlay: true,
        participants: [{ athlete: { id: "304742", displayName: "Nathan Zohoré" } }],
        text: "Own Goal by Nathan Zohoré, Chelsea. Brighton & Hove Albion 2, Chelsea 0.",
      },
      {
        type: { id: "93", text: "Red Card", type: "red-card" },
        clock: { value: 1860, displayValue: "31'" },
        team: { id: "CHE", displayName: "Chelsea" },
        participants: [{ athlete: { id: "301524", displayName: "João Gomes" } }],
        text: "Second yellow card to João Gomes (Chelsea) for a bad foul.",
      },
      {
        type: { id: "94", text: "Yellow Card", type: "yellow-card" },
        clock: { value: 2100, displayValue: "35'" },
        team: { id: "BHA", displayName: "Brighton & Hove Albion" },
        participants: [{ athlete: { displayName: "Pascal Struijk" } }],
        text: "Pascal Struijk (Brighton) is shown the yellow card.",
      }
    );
    summaryObj.commentary.push(
      { sequence: 201, time: { displayValue: "33'" }, type: { text: "" }, text: "Offside, Chelsea. João Pedro is caught offside." },
      { sequence: 205, time: { displayValue: "36'" }, text: "GOAL OVERTURNED BY VAR: Danny Welbeck (Brighton & Hove Albion) scores but the goal is ruled out after a VAR review." },
      { sequence: 206, time: { displayValue: "37'" }, text: "VAR Decision: No Goal Brighton & Hove Albion 2-0 Chelsea." },
      { sequence: 207, time: { displayValue: "38'" }, text: "Álvaro Varesanovic receives a pass in midfield." }
    );

    const before2 = calls.length;
    const r2 = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW + 10 * 60 * 1000, stateFile });
    const round2Texts = calls.slice(before2).map((c) => stripHtmlToPlain(c.body.text || ""));
    const round2Joined = round2Texts.join("\n");

    assert.ok(round2Joined.includes("مرماه"), "نُشر هدف في مرماه (العكسي) بوضوح");
    const ogMsg = round2Texts.find((t) => t.includes("مرماه"));
    assert.ok(ogMsg.includes("ناثان زوهوري"), "اسم مسجل الهدف العكسي بالعربية");
    assert.ok(ogMsg.includes("لاعب تشيلسي"), "نُسب الهدف العكسي لفريق اللاعب الحقيقي (تشيلسي) ولم يُنسب للفريق المستفيد برايتون!");
    assert.ok(!ogMsg.includes("لاعب برايتون"), "لا ننسب اللاعب لفريق الفريق المستفيد (ev.team)");
    assert.ok(round2Joined.includes("صفراء ثانية"), "ذكر «بطاقة صفراء ثانية» عند الطرد بسببها");
    assert.ok(round2Joined.includes("جواو جوميز"), "اسم اللاعب المطرود João Gomes ترجم بالعربية بلا حروف لاتينية");

    const varMsgs = round2Texts.filter((t) => t.includes("ملغٍ"));
    assert.equal(varMsgs.length, 1, "هدف ملغي واحد = رسالة واحدة (سطرا OVERTURNED وVAR Decision دُمجا ولم يتكررا!)");
    assert.ok(varMsgs[0].includes("داني ويلبيك"), "يذكر اللاعب الذي أُلغي هدفه بالعربية");

    const digestMsgs = round2Texts.filter((t) => t.includes("مستجدات المباراة"));
    assert.equal(digestMsgs.length, 1, "رسالة مستجدات واحدة للمباراة في الجولة تجمع الصفراء والتسلل دون إزعاج");
    assert.ok(digestMsgs[0].includes("باسكال سترويك") && digestMsgs[0].includes("حالة تسلل"), "تذكر صفراء وتسلل");
    assert.ok(digestMsgs[0].includes("جواو بيدرو"), "اسم لاعب حالة التسلل João Pedro ترجم للعربية من نص commentary!");
    assert.ok(!/[A-Za-z]/.test(digestMsgs[0]), "رسالة المستجدات كاملةً بلا أي حرف إنجليزي واحد! المحتوى: " + digestMsgs[0]);
    assert.ok(!/[A-Za-z]/.test(ogMsg), "رسالة الهدف في مرماه بلا أي حرف إنجليزي!");
    assert.ok(!round2Joined.includes("Varesanovic"), "لا يتسرب نص إنجليزي من تعليق عادي ليس هدفاً أو تسللاً");

    // الجولة 3: لا أحداث جديدة في نفس المباراة -> صفر رسائل مكررة!
    const before3 = calls.length;
    const r3 = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW + 20 * 60 * 1000, stateFile });
    assert.equal(calls.length, before3, "صفر تكرار للأحداث عبر الجولات المتتابعة!");
    assert.equal(r3.liveCount, 0);

    // الجولة 4: نهاية المباراة بصافرة النهاية والمسجلين مرة واحدة فقط
    matchState = "post";
    homeScore = 2;
    awayScore = 1;
    const before4 = calls.length;
    const r4 = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW + 110 * 60 * 1000, stateFile });
    const ftTexts = calls.slice(before4).map((c) => stripHtmlToPlain(c.body.text || ""));
    const ftMsg = ftTexts.find((t) => t.includes("صافرة النهاية") || t.includes("نهاية المباراة"));
    assert.ok(ftMsg, "نُشرت رسالة صافرة النهاية للمباراة التي غطيناها");
    assert.ok(ftMsg.includes("المسجّلون") || ftMsg.includes("داني ويلبيك"), "ملخص النهاية يتضمن المسجلين");

    const before5 = calls.length;
    await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, newsGapMs: 0, nowMs: NOW + 120 * 60 * 1000, stateFile });
    assert.equal(calls.length, before5, "رسالة النهاية لا تتكرر!");
  } finally {
    globalThis.fetch = origFetch;
  }
});


await test("dryRun حماية صارمة: لا إرسال ولا تعديل لـstate.lineups/matchEvents/quotes/sentNews ولا حتى في الذاكرة، وpruneState ينظف القديم", async () => {
  const state = defaultState();
  state.sentNews["https://www.kooora.com/keep"] = NOW - 3600 * 1000;
  const snapshot = JSON.stringify(state);

  const kickoffIso = new Date(NOW + 40 * 60 * 1000).toISOString();
  const preEv = makeScoreboardEvent("DRY-PRE", "Manchester United", "Lille", "pre", kickoffIso);
  const inKickoffMs = NOW - 5 * 60 * 1000;
  const inEv = makeScoreboardEvent("DRY-IN", "Brighton & Hove Albion", "Chelsea", "in", new Date(inKickoffMs).toISOString(), 1, 0);
  inEv.id = "DRY-IN";
  preEv.id = "DRY-PRE";

  const luSum = (id) => ({
    header: { competitions: [{ status: { type: { state: "pre" } } }] },
    rosters: [
      { homeAway: "home", team: { id: `${id}-H` }, formation: "4-3-3", roster: REAL_HOME_11.map(([n, p], i) => makeRosterEntry(n, p, true, i)) },
      { homeAway: "away", team: { id: `${id}-A` }, formation: "4-4-2", roster: REAL_AWAY_11.map(([n, p], i) => makeRosterEntry(n, p, true, i + 50)) },
    ],
  });
  const liveSum = {
    header: { competitions: [{ status: { type: { state: "in" } }, competitors: [{ homeAway: "home", team: { id: "DRY-IN-H", displayName: "Brighton & Hove Albion" }, score: "1" }, { homeAway: "away", team: { id: "DRY-IN-A", displayName: "Chelsea" }, score: "0" }] }] },
    keyEvents: [{ id: "ke1", type: { id: "70", text: "Goal", type: "goal" }, clock: { value: 180, displayValue: "3'" }, team: { id: "BHA", displayName: "Brighton & Hove Albion" }, scoringPlay: true, participants: [{ athlete: { displayName: "Danny Welbeck" } }], text: "Goal! Brighton and Hove Albion 1, Chelsea 0." }],
    commentary: [],
  };

  let tgCount = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("api.telegram.org")) tgCount++;
    if (u.includes("summary?event=")) {
      if (u.includes("DRY-PRE")) return mockResp(200, luSum("DRY-PRE"));
      return mockResp(200, liveSum);
    }
    if (u.includes("site.api.espn.com")) {
      if (u.includes("eng.1")) return mockResp(200, { events: [preEv] });
      return mockResp(200, { events: [] });
    }
    if (u.includes("kooora") && !u.includes("feed")) return mockResp(200, koooraHtml);
    return mockResp(200, "");
  };

  try {
    const out = await runAutopost({
      mode: "auto",
      maxNews: 1,
      dryRun: true,
      state,
      nowMs: NOW,
      enableMatches: true,
      skipMatchCoverage: false,
      rssItems: [{ guid: "g-dry", title: "ريال مدريد يفوز بثلاثية رائعة في الدوري الإسباني", link: "https://www.kooora.com/news/dry-full", canonicalLink: "https://www.kooora.com/news/dry-full", summary: "فوز ريال مدريد في الليغا الإسبانية بثلاثية", timestamp: NOW - 600000, bucket: "world-results", priority: 150, scope: "world", categories: [], bodyParagraphs: KOOORA_PARAS.slice(0, 5) }],
      fetchBodies: true,
    });
    assert.ok(out.count >= 1, "في dryRun تُحسب منشورات المعاينة ولا تُرسل");
    assert.equal(tgCount, 0, "في dryRun صفر نداءات لتيليجرام!");
    assert.equal(JSON.stringify(state), snapshot, "state لم يتغير نهائياً (لا lineups ولا matchEvents ولا sentNews ولا quotes) في dryRun!");
    assert.deepEqual(state.lineups, {});
    assert.deepEqual(state.matchEvents, {});

    // اختبار عدم حفظ الأحداث عند فشل إرسال تيليجرام فعلياً (dryRun=false لكن API يرد ok:false)
    const failStateFile = path.join(os.tmpdir(), `fail-state-${Date.now()}.json`);
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes("summary?event=")) return mockResp(200, luSum("FAIL-PRE"));
      if (u.includes("site.api.espn.com")) {
        if (u.includes("eng.1")) return mockResp(200, { events: [{ ...makeScoreboardEvent("FAIL-PRE", "Manchester United", "Lille", "pre", kickoffIso), id: "FAIL-PRE" }] });
        return mockResp(200, { events: [] });
      }
      return mockResp(200, { ok: false, description: "Forbidden: bot was removed from the chat" });
    };
    const rf = await runAutopost({ mode: "news", maxNews: 1, rssItems: [], enableMatches: true, nowMs: NOW, stateFile: failStateFile });
    assert.equal(rf.lineupsCount, 0, "لم تُنشر فلا تُحسب مشحونة!");
    const fsFail = fs.existsSync(failStateFile) ? JSON.parse(fs.readFileSync(failStateFile, "utf8")) : null;
    assert.ok(!fsFail || !fsFail.lineups || !fsFail.lineups["FAIL-PRE"], "لا تُحفظ التشكيلة في الذاكرة إن فشل الإرسال!");
    if (fs.existsSync(failStateFile)) fs.unlinkSync(failStateFile);

    // اختبار أن المباريات pre البعيدة (بعد 20 ساعة / يوم) لا تُنشر تشكيلاتها حتى لو كانت rosters فيها 11+11!
    const futureKick = new Date(NOW + 20 * 3600 * 1000).toISOString();
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes("summary?event=")) return mockResp(200, luSum("TOMORROW"));
      if (u.includes("site.api.espn.com")) {
        if (u.includes("eng.1")) return mockResp(200, { events: [{ ...makeScoreboardEvent("TOMORROW", "Manchester United", "Lille", "pre", futureKick), id: "TOMORROW" }] });
        return mockResp(200, { events: [] });
      }
      return mockResp(200, { ok: true, result: { message_id: 999 } });
    };
    const tFile = path.join(os.tmpdir(), `tomorrow-state-${Date.now()}.json`);
    const rt = await runAutopost({ mode: "auto", maxNews: 1, rssItems: [], enableMatches: true, nowMs: NOW, stateFile: tFile });
    assert.equal(rt.lineupsCount, 0, "ممنوع نشر التشكيلات قبل المباراة بيوم كامل (20 ساعة) حتى لو أرسلت ESPN بياناتها!");
    if (fs.existsSync(tFile)) fs.unlinkSync(tFile);

    // pruneState يحذف القديم من lineups (4 أيام) و matchEvents (4 أيام) وquotes (21 يوماً) ويُبقي الجديد
    const pst = defaultState();
    pst.lineups["old"] = NOW - 5 * 24 * 3600 * 1000;
    pst.lineups["fresh"] = NOW - 60 * 60 * 1000;
    pst.matchEvents["oldM"] = { ts: NOW - 6 * 24 * 3600 * 1000 };
    pst.matchEvents["freshM"] = { ts: NOW - 30 * 60 * 1000 };
    pst.quotes["oldQ"] = NOW - 25 * 24 * 3600 * 1000;
    pst.quotes["freshQ"] = NOW - 2 * 24 * 3600 * 1000;
    pruneState(pst, NOW);
    assert.deepEqual(Object.keys(pst.lineups), ["fresh"]);
    assert.deepEqual(Object.keys(pst.matchEvents), ["freshM"]);
    assert.deepEqual(Object.keys(pst.quotes), ["freshQ"]);
  } finally {
    globalThis.fetch = origFetch;
  }
});


await test("كووورة: نقطع بطاقة الكاتب وسيرته الذاتية وروابط مقالاته أسفل <article> فلا يتسرب ذكر «موقع كووورة» ولا نصوص خارج الموضوع", () => {
  const realParas = [
    "انفرد الهلال بصدارة الدوري السعودي للمحترفين روشن بعد فوزه الكبير على مضيفه الرياض بنتيجة أربعة أهداف دون رد في مباراة مؤجلة من الجولة التاسعة.",
    "وحسم الهلال الشوط الأول بثلاثة أهداف سجلها اللاعبون في الدقائق 26 و43 والأولى من الوقت بدل الضائع ليعم الفرح مدرجات الملعب.",
    "وأضاف الظهير الفرنسي الهدف الرابع في الدقيقة 60 بعد تمريرة متقنة وضعته أمام مرمى الحارس بشكل انفرد على إثرها ووضع الكرة في الشباك.",
    "واختتم الفريق السعودي مبارياته بالدوري هذا العام متقدماً في جدول الترتيب العام قبل موعد القمة المرتقبة في بداية العام القادم.",
    "في المقابل، تلقى فريق الرياض خسارته التاسعة هذا الموسم ليتراجع في سلم جدول الترتيب إلى المركز الخامس عشر وسط قلق جماهيره.",
    "وأكد مدرب الفريق في تصريحات بعد اللقاء أن المستوى البدني والتكتيكي تحسن كثيراً وأن الفريق مستعد للمراحل القادمة بأفضل شكل ممكن.",
  ];
  const html = `<html><head><meta property="og:image" content="https://assets.kooora.com/images/v3/getty-hilal.jpg" /></head><body>
  <article>
    <h1>الهلال يكتسح الرياض برباعية</h1>
    ${realParas.map((t) => `<p>${t}</p>`).join("\n")}
    <p><a href="https://www.kooora.com/news/other1">اقرأ أيضا: 8 أهداف لا تستر العيوب</a></p>
    <p>صحفي متخصص في الكرة العالمية على موقع كووورة</p>
    <p>بدأت رحلتي في عالم الصحافة عام 2012 من بوابة جريدة التحرير المصرية، حيث تخصصت في البداية بمجال الصحافة الرياضية منذ أكثر من عشر سنوات.</p>
    <p>نشرت خلال عملي في كووورة العديد من التقارير والقصص والتحليلات أبرزها:</p>
    <p>لوكا مودريتش.. محارب رفض اللعب باسمه</p>
    <p>رودريجو.. من طفل الريمونتادا إلى الرجل الغامض في مشروع ألونسو</p>
  </article></body></html>`;
  const item = { title: "الهلال يكتسح الرياض برباعية وينفرد بصدارة دوري روشن", summary: "الهلال يفوز على الرياض بأربعة أهداف في الدوري السعودي", link: "https://www.kooora.com/news/hilal-riyadh", sourceName: "كووورة" };
  const paras = extractArticleParagraphs(html, item);
  assert.ok(isSufficientBody(paras), "المتن الحقيقي كافٍ وصالح");
  assert.deepEqual(paras, realParas, "المتن يطابق فقرات الخبر الحقيقية الست حرفياً وبترتيبها!");
  const joined = paras.join(" ");
  assert.ok(!joined.includes("كووورة"), "لا يظهر اسم موقع كووورة داخل المتن المنشور!");
  assert.ok(!joined.includes("رودريجو") && !joined.includes("مودريتش"), "لا تتسرب مقالات ذات صلة من ذيل الكاتب!");
  assert.ok(!joined.includes("جريدة التحرير") && !joined.includes("رحلتي"), "لا تتسرب السيرة الذاتية للكاتب!");
  const post = composeNewsPost({ ...item, bodyParagraphs: paras, imageUrl: "https://assets.kooora.com/images/v3/getty-hilal.jpg" });
  assert.equal(post.disablePreview, true);
  assert.ok(!post.text.includes("كووورة") && !post.caption.includes("كووورة"));
});


await test("كووورة (بنية fco الفعلية المقاسة): فقرات الخبر بعد fco-without-article-body وداخل <article> تبقى كاملة ويبقى قسم fco-author-bio خارجها", () => {
  const realBody = [
    "هاجم جاري نيفيل، نجم مانشستر يونايتد السابق، أليسون إدوارد، مهاجم أستون فيلا، بعد تدخل عنيف على بيب تشافاريا خلال الفوز على تشيلسي.",
    "وقال نيفيل، خلال تعليقه على المباراة: كان ذلك جنونًا، أتعاطف مع أوناي إيمري بشأن القرار الأول، لكن ما حدث بعد ذلك كان أمرًا غريبًا.",
    "وأضاف نيفيل أن اللاعب البرازيلي كان محظوظًا للغاية بعد تراجع الحكم عن قرار طرده عقب مراجعة تقنية حكم الفيديو المساعد.",
    "وكان أليسون قد اقترب من التحول من بطل إلى متهم أمام تشيلسي، بعدما أشهر الحكم في البداية بطاقة حمراء مباشرة في وجهه بسبب ذلك التدخل.",
    "وتراجع الفريق إلى المركز العاشر في جدول ترتيب الدوري الإنجليزي الممتاز عقب هذه الهزيمة المفاجئة على أرضه وأمام جماهيره.",
    "على الجانب الآخر، عاش أستون فيلا تحولًا لافتًا تحت قيادة أوناي إيمري ليصعد إلى المراكز المؤهلة للمسابقات الأوروبية بهذا الانتصار المهم.",
  ];
  const html = `<html><body>
    <article>
      <h1>بسبب تصرفه الجنوني.. نيفيل يصب غضبه على قاتل تشيلسي</h1>
      <div class="fco-without-article-body">
        ${realBody.map((t) => `<p>${t}</p>`).join("\n")}
      </div>
      <section class="fco-end-of-article-slot">
        <section class="fco-author-bio">
          <div class="fco-author-bio__card">
            <header class="fco-author-bio__header"><p>بقلم أحمد صلاح الدين</p><p>Senior Editor</p></header>
            <div class="fco-author-bio__bio">
              <p>تمثل الصحافة والكتابة لي شغفا قبل أن تكون مهنة ودراسة، فمنذ خطواتي الأولى في هذا الطريق أواخر عام 2010 وأنا أنسج حكاياتي.</p>
              <p>أغوص في تغطية وتحليل كرة القدم من زوايا متعددة: إحصائيات دقيقة، تكتيكات معقدة، وخطط تكشف أسرار الصراع.</p>
              <p>تنوعت تجربتي بين عدة مواقع عربية مرموقة: في مصر، الأردن، السعودية، ومثل وكووورة الذي أعمل به محرر ديسك منذ عام 2019.</p>
              <p>بدأ شغفي بكرة القدم مبكرًا، وتحديدًا في عمر السادسة خلال كأس العالم 1994 في تلك الذكريات الجميلة مع الأسرة.</p>
              <p>ومع مرور السنوات وازدياد انجذابي لكرة القدم العالمية، بقيت بعض المباريات علامة فارقة في تكويني الكروي.</p>
              <p>حساباتي على منصات التواصل الاجتماعي:</p>
            </div>
          </div>
        </section>
      </section>
    </article>
  </body></html>`;
  const item = { title: "بسبب تصرفه الجنوني.. نيفيل يصب غضبه على قاتل تشيلسي", summary: "هاجم جاري نيفيل أليسون إدوارد", link: "https://www.kooora.com/news/test", sourceName: "كووورة" };
  const paras = extractArticleParagraphs(html, item);
  assert.ok(isSufficientBody(paras), "المتن الست الحقيقي يجتاز isSufficientBody!");
  assert.deepEqual(paras, realBody, "يجب أن تُرجع فقرات متن الخبر الست كاملة دون اقتطاع ولا بطاقة كاتب!");
  const joined = paras.join(" ");
  assert.ok(!joined.includes("الصحافة والكتابة") && !joined.includes("حساباتي") && !joined.includes("Senior Editor"), "لا تسريب لأي سيرة كاتب!");

  // حالة غياب الكلاس تماماً وبقاء بطاقة الكاتب كنص عادي داخل <article>: نقطع عند أول جملة تعريفية ونحتفظ بكل الفقرات الخبرية
  const html2 = `<html><body><article>${realBody.map((t) => `<p>${t}</p>`).join("")}<p>بدأ شغفي بكرة القدم مبكراً في عام ألف وتسعمئة وأربعة وتسعين حين كنت صغيراً أشاهد البطولة مع أبي.</p><p>لحظات لا يمكن نسيانها من كأس العالم ومتابعة نجوم الكرة طوال السنوات الماضية.</p></article></body></html>`;
  assert.deepEqual(extractArticleParagraphs(html2, item), realBody, "نقطع البطاقة عند أول جملة تعريف حتى بلا كلاسات CSS ولا نمسّ فقرة الخبر الأخيرة!");
});


await test("عناوين الفيديو التي تبدأ بـ«فيديو:» تُرفض من getEligibleNews ولا تُنشر في القناة", () => {
  const now = Date.now();
  const pub = new Date(now - 4 * 60 * 1000).toUTCString();
  const xml = `<rss version="2.0"><channel><title>كووورة</title>
    <item><title><![CDATA[فيديو: أليسون يقود أستون فيلا للفوز على تشيلسي بهدفين في الدوري الإنجليزي]]></title><link>https://www.kooora.com/news/vtitle1</link><guid>vtitle1</guid><pubDate>${pub}</pubDate><description>تقرير كرة قدم إنجليزي مهم</description></item>
    <item><title><![CDATA[أليسون يتألق ويقود أستون فيلا لفوز ثمين على تشيلسي في الدوري الإنجليزي الممتاز]]></title><link>https://www.kooora.com/news/normal2</link><guid>normal2</guid><pubDate>${pub}</pubDate><description>فوز أستون فيلا في الدوري الإنجليزي</description></item>
  </channel></rss>`;
  const items = parseRssFeed(xml, "كووورة");
  const eligible = getEligibleNews(items, defaultState(), now);
  assert.equal(eligible.length, 1, "تبقى الفقرة الخبرية العادية فقط ويُرفض عنوان الفيديو!");
  assert.ok(eligible[0].link.includes("normal2"));
  assert.ok(!eligible.some((e) => e.title.includes("فيديو:")));
});

await test("دمج ذاكرة البوت (mergeStates) لا يفقد أي خبر أو تشكيلة أو هدف أو تصريح أو نهاية مباراة بين الجولات المستمرة والتشغيل اليدوي", () => {
  const t1 = Date.now() - 5 * 60 * 1000;
  const t2 = Date.now();
  const a = {
    sentNews: { "https://kooora.com/a1": t1 },
    sentNewsTitles: [{ title: "عنوان أول", ts: t1 }],
    lineups: { "101": t1 },
    matchEvents: {
      "501": { ts: t1, kickoffSent: t1, finalSent: 0, sent: { "goal-1": t1 } },
    },
    quotes: { "q1": t1 },
    lastRunAt: new Date(t1).toISOString(),
  };
  const b = {
    sentNews: { "https://kooora.com/b2": t2 },
    sentNewsTitles: [
      { title: "عنوان ثانٍ", ts: t2 },
      { title: "عنوان أول", ts: t1 + 1000 },
    ],
    lineups: { "202": t2 },
    matchEvents: {
      "501": { ts: t2, kickoffSent: 0, finalSent: t2, sent: { "goal-2": t2 } },
    },
    quotes: { "q2": t2 },
    lastRunAt: new Date(t2).toISOString(),
  };
  const merged = mergeStates(a, b);
  assert.ok(merged.sentNews["https://kooora.com/a1"], "خبر الجولة أ محفوظ");
  assert.ok(merged.sentNews["https://kooora.com/b2"], "خبر الجولة ب محفوظ");
  assert.equal(merged.sentNewsTitles.filter((x) => x.title === "عنوان أول").length, 1, "لا تكرار للعنوان الواحد في ذاكرة التشابه");
  assert.equal(merged.lineups["101"], t1);
  assert.equal(merged.lineups["202"], t2);
  assert.equal(merged.quotes.q1, t1);
  assert.equal(merged.quotes.q2, t2);
  assert.equal(merged.matchEvents["501"].sent["goal-1"], t1, "هدف المباراة الأول محفوظ");
  assert.equal(merged.matchEvents["501"].sent["goal-2"], t2, "هدف المباراة الثاني محفوظ");
  assert.equal(merged.matchEvents["501"].kickoffSent, t1, "بداية المباراة المرسلة لا تضيع");
  assert.equal(merged.matchEvents["501"].finalSent, t2, "صافرة النهاية المرسلة لا تتكرر أبداً بعد الدمج");

  // تأكد أن mergeStates لا يعدّل الكائنات الأصلية وأن pruneState ينظّف العناصر القديمة فقط
  assert.equal(a.matchEvents["501"].finalSent, 0, "الكائن الأصلي لم يُغيّر");
  const oldTs = t2 - 20 * 24 * 3600 * 1000; // أقدم من 14 يوماً
  const withOld = mergeStates(merged, { sentNews: { "https://old.example/1": oldTs } });
  pruneState(withOld, t2);
  assert.ok(!withOld.sentNews["https://old.example/1"], "الأخبار الأقدم من 14 يوماً تُنظّف");
  assert.ok(withOld.sentNews["https://kooora.com/a1"], "الأخبار الحديثة تبقى");
});

await test("مزامنة الذاكرة عبر فرع git المعزول bot-state تعمل فعلياً مع git حقيقي (سحب/دفع/دمج) دون لمس main أو ملفات الموقع", async () => {
  const gitRoot = path.join(tmpRoot, "sync-git");
  fs.mkdirSync(gitRoot, { recursive: true });
  const bare = path.join(gitRoot, "origin.git");
  const repoA = path.join(gitRoot, "cloneA");
  const repoB = path.join(gitRoot, "cloneB");

  const g = (args, cwd) =>
    execFileSync("git", args, {
      cwd: cwd || gitRoot,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Tester",
        GIT_AUTHOR_EMAIL: "tester@example.com",
        GIT_COMMITTER_NAME: "Tester",
        GIT_COMMITTER_EMAIL: "tester@example.com",
      },
    }).trim();

  g(["init", "--bare", "-b", "main", bare], gitRoot);
  g(["clone", bare, repoA], gitRoot);
  fs.writeFileSync(path.join(repoA, "site-marker.txt"), "website file must never be touched\n", "utf8");
  g(["add", "site-marker.txt"], repoA);
  g(["commit", "-m", "init site"], repoA);
  g(["push", "origin", "main"], repoA);
  const mainHeadBefore = g(["rev-parse", "origin/main"], repoA);

  // ج1: pull قبل وجود فرع bot-state لا يفشل وينشئ ملف ذاكرة صحيحاً
  const pullBeforePush = execFileSync("node", [path.resolve("scripts/sync-bot-state.mjs"), "pull", ".cache/telegram-state.json"], {
    cwd: repoA,
    encoding: "utf8",
    timeout: 15000,
  });
  assert.ok(pullBeforePush.includes("ذاكرة البوت"), "pull أولي آمن ويخرج بنجاح");

  const tNow = Date.now();
  // تشغيل A يحفظ خبره وأهدافه عبر push
  fs.mkdirSync(path.join(repoA, ".cache"), { recursive: true });
  const stA = defaultState();
  stA.sentNews["https://kooora.com/from-A"] = tNow;
  stA.matchEvents["9001"] = { ts: tNow, kickoffSent: tNow, finalSent: 0, sent: { "evA": tNow } };
  fs.writeFileSync(path.join(repoA, ".cache/telegram-state.json"), JSON.stringify(stA), "utf8");
  execFileSync("node", [path.resolve("scripts/sync-bot-state.mjs"), "push", ".cache/telegram-state.json"], {
    cwd: repoA,
    encoding: "utf8",
    timeout: 20000,
  });

  // تشغيل B (مستنسخ ضحل بعمق 1 تماماً مثل GitHub Actions) يحمل أخباره وأهدافه وصافرة النهاية
  g(["clone", "--depth", "1", bare, repoB], gitRoot);
  fs.mkdirSync(path.join(repoB, ".cache"), { recursive: true });
  const stB = defaultState();
  stB.sentNews["https://skynews.com/from-B"] = tNow + 1000;
  stB.matchEvents["9001"] = { ts: tNow + 1000, kickoffSent: 0, finalSent: tNow + 1000, sent: { "evB": tNow + 1000 } };
  fs.writeFileSync(path.join(repoB, ".cache/telegram-state.json"), JSON.stringify(stB), "utf8");
  execFileSync("node", [path.resolve("scripts/sync-bot-state.mjs"), "push", ".cache/telegram-state.json"], {
    cwd: repoB,
    encoding: "utf8",
    timeout: 20000,
  });

  // تشغيل C جديد يجلب فرع bot-state فقط ويقرأ الاتحاد الكامل للذاكرة
  const repoC = path.join(gitRoot, "cloneC");
  g(["clone", "--depth", "1", bare, repoC], gitRoot);
  execFileSync("node", [path.resolve("scripts/sync-bot-state.mjs"), "pull", ".cache/telegram-state.json"], {
    cwd: repoC,
    encoding: "utf8",
    timeout: 20000,
  });
  const pulled = JSON.parse(fs.readFileSync(path.join(repoC, ".cache/telegram-state.json"), "utf8"));
  assert.equal(pulled.sentNews["https://kooora.com/from-A"], tNow, "خبر الجولة A وصل عبر bot-state");
  assert.equal(pulled.sentNews["https://skynews.com/from-B"], tNow + 1000, "خبر الجولة B وصل عبر bot-state");
  assert.equal(pulled.matchEvents["9001"].sent.evA, tNow);
  assert.equal(pulled.matchEvents["9001"].sent.evB, tNow + 1000);
  assert.equal(pulled.matchEvents["9001"].finalSent, tNow + 1000);

  // نتأكد أن main في origin لم يتغير إطلاقاً وأن فرع bot-state يحوي ملف الذاكرة الواحد فقط (لا ملفات موقع)
  assert.equal(g(["rev-parse", "origin/main"], repoA), mainHeadBefore, "main لم يُمسّ نهائياً!");
  const botHead = g(["ls-remote", "origin", "refs/heads/bot-state"], repoC).split(/\s+/)[0];
  assert.ok(botHead && botHead.length === 40, "فرع bot-state موجود فعلياً في origin");
  const treeFiles = g(["ls-tree", "-r", "--name-only", botHead], repoC).split("\n").filter(Boolean);
  assert.deepEqual(treeFiles, ["telegram-state.json"], "فرع bot-state معزول تماماً ويحوي ملف الذاكرة فقط ولا يحوي ملفات الموقع");
});

await test("حارس وصلة النبضات الواحدة يميّز بدقة بين الوصلات المكتملة والمحرّك النشط ولا يقطع التسليم الطبيعي", async () => {
  const currentId = 999;
  assert.equal(
    hasActiveOtherRun(
      [
        { id: 999, status: "in_progress" }, // نحن أنفسنا
        { id: 990, status: "completed" },   // وصلة سابقة اكتملت بنجاح
        { id: 989, status: "completed" },   // أو انتهت بحالة أخرى لكن status=completed
      ],
      currentId
    ),
    false,
    "لا يُحسب نفس الرن ولا الجولات المكتملة كمحرّك آخر نشط"
  );
  assert.equal(hasActiveOtherRun([{ id: 991, status: "in_progress" }], currentId), true, "وجود وصلة in_progress أخرى يمنع التكرار");
  assert.equal(hasActiveOtherRun([{ id: 991, status: "queued" }], currentId), true, "وجود وصلة في الطابور يمنع التراكم");

  const outFile = path.join(tmpRoot, "guard-output.txt");
  fs.writeFileSync(outFile, "", "utf8");
  const prevOut = process.env.GITHUB_OUTPUT;
  try {
    process.env.GITHUB_OUTPUT = outFile;
    const skipped = await runHeartbeatGuard({
      runId: currentId,
      maxChecks: 3,
      sleepMs: 0,
      fetchRuns: async () => [{ id: 991, status: "in_progress" }],
    });
    assert.equal(skipped, true, "يحجب الوصلة الزائدة بعد استمرار وجود محرّك نشط");
    assert.ok(fs.readFileSync(outFile, "utf8").includes("skip=true"));
    fs.writeFileSync(outFile, "", "utf8");
    const skipped2 = await runHeartbeatGuard({
      runId: currentId,
      maxChecks: 3,
      sleepMs: 0,
      fetchRuns: async () => [{ id: 990, status: "completed" }],
    });
    assert.equal(skipped2, false, "يمرّر الوصلة الخلفية بأمان بعد أن تُنهي الوصلة السابقة نفسها");
    assert.ok(fs.readFileSync(outFile, "utf8").includes("skip=false"));
  } finally {
    if (prevOut === undefined) delete process.env.GITHUB_OUTPUT;
    else process.env.GITHUB_OUTPUT = prevOut;
  }
});

await test("فلاتر منع التطابق الخاطئ: «بوسليماني» وزير الاتصال لا تُقبل بأنها «سليماني»، وأخبار الوفيات والتعازي والوزارات لا تنزل في القناة", () => {
  const now = Date.now();
  const raw = [
    {
      title: "بالصور.. سيدي السعيد وبوسليماني يحضران حفل توزيع جوائز المسابقة الوطنية للصحافة البيئية",
      link: "https://www.ennaharonline.com/abc/minister-env",
      canonicalLink: "https://www.ennaharonline.com/abc/minister-env",
      feedUrl: "https://www.ennaharonline.com/feed/",
      sourceName: "النهار أونلاين",
      summary: "حضر وزير الاتصال محمد بوسليماني حفل توزيع جوائز المسابقة الوطنية للصحافة البيئية.",
      timestamp: now - 30 * 60 * 1000,
    },
    {
      title: "أندية البطولة المحترفة تعزّي في وفاة أحد مناصري مولودية الجزائر",
      link: "https://www.echoroukonline.com/xyz/condolence",
      canonicalLink: "https://www.echoroukonline.com/xyz/condolence",
      feedUrl: "https://www.echoroukonline.com/feed/",
      sourceName: "الشروق أونلاين",
      summary: "توالت رسائل التعزية عقب الحادث.",
      timestamp: now - 20 * 60 * 1000,
    },
    {
      title: "إسلام سليماني يقود الهجوم ويسجل هدف الفوز لفريقه في الدوري",
      link: "https://www.kooora.com/slimani-goal-real",
      canonicalLink: "https://www.kooora.com/slimani-goal-real",
      feedUrl: "https://feeds.footballco.com/kooora/feed/6p5bsxot7te8yick",
      sourceName: "كووورة",
      summary: "هدف قاتل في الدقيقة 90 لمهاجم المنتخب الوطني إسلام سليماني.",
      timestamp: now - 15 * 60 * 1000,
    },
  ];
  const eligible = getEligibleNews(raw, defaultState(), now);
  assert.equal(eligible.length, 1, "يُرفض خبر وزير الاتصال وخبر التعازي ويمرّ فقط خبر كرة القدم الحقيقي");
  assert.ok(eligible[0].link.includes("slimani-goal-real"));
});

await test("منظّف روابط «هاي كورة» القديمة يستهدف فقط الرسائل ذات الروابط الخارجية hihi2.com ولا يلمس أي خبر من أخبارنا", () => {
  const sampleHtml = [
    'data-post="SportNews2300/230"><div class="tgme_widget_message_text">⚽ أخبار كرة القدم 🔗 اقرأ الخبر كاملاً 📰 المصدر: هاي كورة <a href="https://hihi2.com/2026/12/22/p123.html">https://hihi2.com/2026/12/22/p123.html</a></div>',
    'data-post="SportNews2300/231"><div class="tgme_widget_message_text">خبر كامل متننا النظيف داخل القناة بلا أي رابط ولا كلمة مصدر.</div>',
    'data-post="SportNews2300/232"><div class="tgme_widget_message_text">ذكر الخبر عبارة هاي كورة فقط كاسم صحيفة دون أي رابط hihi2 في الرسالة.</div>',
    'data-post="SportNews2300/233"><div class="tgme_widget_message_text"><a href="https://www.kooora.com">رابط كووورة فقط بدون هاي كورة ولا قالب المصدر</a></div>',
  ].join('</div><div class="tgme_widget_message" ');
  assert.deepEqual(findLegacyStubIds(sampleHtml), [230], "لا يُحذف إلا بلوك رسالة الروابط الخارجية hihi2.com بالقالب القديم وحده");
});


function makeFakeMp4(sizeBytes) {
  const b = Buffer.alloc(sizeBytes, 0x42);
  b.write("ftyp", 4, "ascii");
  b.write("M4V ", 8, "ascii");
  return b;
}

function buildJwSources() {
  return [
    { file: "https://cdn.jwplayer.com/manifests/TestId.mp4.mpd", type: "application/dash+xml" },
    { file: "https://cdn.jwplayer.com/manifests/TestId.m3u8", type: "application/vnd.apple.mpegurl" },
    { file: "https://cdn.jwplayer.com/videos/TestId-a180.mp4", type: "video/mp4", height: 180, width: 320, filesize: 8000000 },
    { file: "https://cdn.jwplayer.com/videos/TestId-a270.mp4", type: "video/mp4", height: 270, width: 480, filesize: 11500000 },
    { file: "https://cdn.jwplayer.com/videos/TestId-a406.mp4", type: "video/mp4", height: 406, width: 720, filesize: 17600000 },
    { file: "https://cdn.jwplayer.com/videos/TestId-a720.mp4", type: "video/mp4", height: 720, width: 1280, filesize: 40100000 },
    { file: "https://cdn.jwplayer.com/videos/TestId-aud.m4a", type: "audio/mp4", filesize: 1700000 },
    { file: "https://cdn.jwplayer.com/videos/TestId-1080.mp4", type: "video/mp4", height: 1080, width: 1920, filesize: 78000000 },
  ];
}

await test("sendVideoMultipart يرسل MP4 كملف FormData Multipart أصلي (وليس رابط URL) مع supports_streaming وبلا Content-Type يدوي", async () => {
  const origFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 777 } }) };
  };
  try {
    process.env.TELEGRAM_BOT_TOKEN = "test-token-for-unit";
    const r = await sendVideoMultipart({
      chatId: "@SportNews2300",
      video: makeFakeMp4(12000),
      filename: "goal.mp4",
      caption: "<b>🎬 هدف بالفيديو</b>",
      duration: 59,
    });
    assert.equal(r.ok, true);
    assert.equal(r.messageId, 777);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.endsWith("/sendVideo"), "يستعمل method sendVideo لا sendMessage");
    const init = calls[0].init;
    assert.equal(init.headers, undefined, "لا ترويسة Content-Type يدوية كي يبني fetch حدود multipart بنفسه");
    assert.ok(init.body instanceof FormData, "الجسم FormData Multipart فعلاً");
    const fd = init.body;
    assert.equal(fd.get("chat_id"), "@SportNews2300");
    assert.equal(fd.get("supports_streaming"), "true");
    assert.equal(fd.get("duration"), "59");
    assert.equal(fd.get("parse_mode"), "HTML");
    const vid = fd.get("video");
    assert.ok(vid && typeof vid.arrayBuffer === "function", "حقل video هو ملف Blob قابل للقراءة وليس نص رابط!");
    assert.equal(vid.size, 12000);
    assert.equal(vid.type, "video/mp4");

    const before = calls.length;
    const rd = await sendVideoMultipart({ chatId: "@SportNews2300", video: makeFakeMp4(12000), caption: "تجربة" }, { dryRun: true });
    assert.equal(rd.ok, true);
    assert.equal(calls.length, before, "dryRun لا يرسل أي طلب شبكة إطلاقاً");
  } finally {
    globalThis.fetch = origFetch;
    delete process.env.TELEGRAM_BOT_TOKEN;
  }
});

await test("تصنيف مقاطع ESPN بدقة: الأهداف الفردية فقط تمر كأهداف (لا طرد ولا تصدية ولا مؤتمر فيه كلمة goals ولا ملخص كهدف مفرد)", () => {
  const goalTitles = [
    "Nelson Deossa finds the back of the net for Real Betis",
    "Robert Navarro slots in the goal for Athletic Club",
    "Adrián Niño slots in the goal for Málaga",
    "Alfonso Herrero scores own goal",
    "Kylian Mbappé scores from the spot",
    "Kylian Mbappé scores in the 65'",
    "Jude Bellingham finds the back of the net for Real Madrid",
    "Adrián Niño gets on the scoresheet for Málaga",
    "Marcos Llorente with a Spectacular Goal",
    "Dávid Hancko gets on the scoresheet for Atletico Madrid",
  ];
  for (const t of goalTitles) assert.equal(classifyEspnVideoTitle(t), "goal", `هدف فردي حقيقي: ${t}`);

  assert.notEqual(classifyEspnVideoTitle("Iñaki Williams sees red and is sent off"), "goal");
  assert.equal(classifyEspnVideoTitle("Iñaki Williams sees red"), "skip");
  assert.equal(classifyEspnVideoTitle("Alfonso Herrero makes a nice stop"), "skip");
  assert.equal(classifyEspnVideoTitle("Sevilla vs. Racing Santander - Game Highlights"), "highlight");
  assert.equal(classifyEspnVideoTitle("Alonso: Chelsea are conceding too many goals from small"), "presser");
  assert.equal(classifyEspnVideoTitle("Hislop: Man United will feel hard done by in Arsenal defeat"), "presser");

  const v = {
    headline: "Adrián Niño slots in the goal for Málaga",
    links: {
      mobile: { href: "https://watch.auth.api.espn.com/video/auth/brightcove/123" },
      source: { href: "https://espnmedia-cdn.akamaized.net/espn/media/16x9/wsc/2026/1220/abc/abc.mp4" },
    },
  };
  assert.equal(extractEspnMp4Url(v), "https://espnmedia-cdn.akamaized.net/espn/media/16x9/wsc/2026/1220/abc/abc.mp4");
});

await test("استخراج معرّفات JWPlayer والجودات: يتجاهل m3u8/mpd والصوت m4a ويختار MP4 فيديو 720x406 بحجم مناسب", () => {
  const html = 'data="https:\\/\\/cdn.jwplayer.com\\/videos\\/KUkT5hlt-xyz.mp4" {"mediaId":"RpeE6OF9"} https://cdn.jwplayer.com/videos/RpeE6OF9-1080.mp4';
  assert.deepEqual(extractJwMediaIds(html).sort(), ["KUkT5hlt", "RpeE6OF9"].sort());

  const chosen = pickJwMp4Source({ sources: buildJwSources() });
  assert.ok(chosen, "وجد مصدر MP4");
  assert.equal(chosen.height, 406, "اختار جودة 720x406 الواضحة وليس الصوت أو 1080p الضخم");
  assert.ok(chosen.url.includes("TestId-a406.mp4"));
  assert.ok(chosen.filesize <= 26 * 1024 * 1024);
});

await test("تصنيف فيديوهات الأندية والدوريات (JWPlayer) للأنواع الأربعة مع كابشنات عربية نظيفة وفلترة المحتوى غير المرغوب", () => {
  const hl1 = classifyBundesligaVideo({ title: "Schalke 2-1 Borussia M'gladbach", duration: 123, tags: "LANG_EN,highlights" });
  assert.equal(hl1.kind, "highlight");
  const cap1 = composeBundesligaCaption(hl1);
  assert.ok(cap1.includes("شالكه") && cap1.includes("بوروسيا مونشنغلادباخ") && cap1.includes("2 - 1"));
  assert.ok(isCleanArabicVideoCaption(cap1));

  const hl2 = classifyBundesligaVideo({ title: "Freiburg 2-1 VfB Stuttgart ", duration: 123, tags: "LANG_EN,DFL-OBJ-1" });
  assert.equal(hl2.kind, "highlight", "ملخص مباراة 2-1 يُصنّف ملخصاً حتى لو نقص وسم highlights نصاً");
  assert.ok(composeBundesligaCaption(hl2).includes("شتوتغارت"));

  const goals = classifyBundesligaVideo({ title: "Top 5 goals from Matchday 14", duration: 57, tags: "LANG_EN,goals" });
  assert.equal(goals.kind, "goals");
  assert.ok(isCleanArabicVideoCaption(composeBundesligaCaption(goals)));

  const pr = classifyBundesligaVideo({ title: "Niko Kovač: 'We want to stay top'", duration: 98, tags: "LANG_EN,presser,niko kovac" });
  assert.equal(pr.kind, "presser");
  assert.equal(pr.speakerAr, "نيكو كوفاك");
  assert.ok(isCleanArabicVideoCaption(composeBundesligaCaption(pr)));

  const tr = classifyBundesligaVideo({ title: "Saibari back training", duration: 15, tags: "Club Content" });
  assert.equal(tr.kind, "training");
  assert.ok(composeBundesligaCaption(tr).includes("تدريبات"));

  assert.equal(classifyBundesligaVideo({ title: "BL2's December Goal of the Month nominees", duration: 150, tags: "bundesliga 2,Goal of the Month" }), null);
  assert.equal(classifyBundesligaVideo({ title: "Women Bundesliga highlights", duration: 120, tags: "highlights,women" }), null);
  assert.equal(classifyBundesligaVideo({ title: "Germany U21 vs France U21", duration: 120, tags: "highlights" }), null);
  assert.equal(classifyBundesligaVideo({ title: "Muheim wins October's Goal of the Month!", duration: 23, tags: "Voting-Sieger" }), null);
});

await test("مطابقة مقطع الهدف بحدث الهدف الحقيقي تعطي المسجّل والدقيقة الصحيحة ولا تخترع مسجّلاً عند الشك", () => {
  const NOWX = Date.parse("2026-12-20T20:00:00Z");
  const m = {
    id: "M901", slug: "esp.1", leagueNameAr: "الدوري الإسباني (ليغا)", leagueShortAr: "الدوري الإسباني",
    kickoffMs: NOWX, state: "in",
    home: { id: "11", ar: "رايو فايكانو", raw: "Rayo Vallecano", score: 1 },
    away: { id: "22", ar: "مالاغا", raw: "Málaga", score: 1 },
  };
  const summary = {
    keyEvents: [
      { id: "EV1", type: { text: "Goal", type: "goal" }, clock: { displayValue: "3'", value: 180 }, scoringPlay: true, team: { id: "22", displayName: "Málaga" }, participants: [{ athlete: { displayName: "Adrián Niño" } }], text: "Goal! Rayo Vallecano 0, Málaga 1. Adrián Niño scores." },
      { id: "EV2", type: { text: "Goal", type: "goal" }, clock: { displayValue: "22'", value: 1320 }, scoringPlay: true, team: { id: "11", displayName: "Rayo Vallecano" }, participants: [{ athlete: { displayName: "Isi Palazón" } }], text: "Goal! Rayo Vallecano 1, Málaga 1. Isi Palazón scores." },
    ],
  };
  const r1 = matchEspnGoalToEvent({ headline: "Adrián Niño slots in the goal for Málaga", pubMs: NOWX + 20 * 60000 }, m, summary);
  assert.ok(r1.goal, "وجد الهدف المقابل");
  assert.ok(r1.goal.key.includes("EV1"), "ربطه بالهدف الأول للاعب أدريان نينيو لا بالهدف الثاني");
  const cap1 = composeGoalVideoCaption(m, r1.goal);
  assert.ok(cap1.includes("أدريان نينيو") && cap1.includes("3'") && cap1.includes("🎬"));
  assert.ok(!cap1.includes("22'"));

  // عنوان غير معروف اللاعب فيه («لقطة مذهلة» باسم غير موجود بين الأحداث وبدون دقيقة): لا يجب اختلاق مسجّل خاطئ!
  const used = new Set([r1.goal.key]);
  const rUnsure = matchEspnGoalToEvent({ headline: "Random Player with a Spectacular Goal", pubMs: NOWX + 30 * 60000 }, m, summary, used);
  assert.equal(rUnsure.goal, null, "لا يُنسب الهدف لمسجّل غير مؤكد");
  const capUnsure = composeGoalVideoCaption(m, rUnsure.goal);
  assert.ok(capUnsure.includes("رايو فايكانو × مالاغا") && !capUnsure.includes("Random Player") && isCleanArabicVideoCaption(capUnsure));
});

await test("runVideoCoverage الكامل (بيانات اختبار بلا شبكة): أهداف حقيقية بالفيديو + فيديو حصري، وضغط الهدف الثقيل، ولا يكرر شيئاً بالجولة الثانية!", async () => {
  const NOWV = Date.parse("2026-12-20T20:00:00Z");
  const st = defaultState();
  let persistCount = 0;
  const m = {
    id: "M1001", slug: "esp.1", leagueNameAr: "الدوري الإسباني (ليغا)", leagueShortAr: "الدوري الإسباني", leaguePriority: 99,
    kickoffMs: NOWV - 50 * 60000, state: "in",
    home: { id: "11", ar: "رايو فايكانو", raw: "Rayo Vallecano", score: 1 },
    away: { id: "22", ar: "مالاغا", raw: "Málaga", score: 1 },
  };
  const summary = {
    keyEvents: [
      { id: "G1", type: { text: "Goal", type: "goal" }, clock: { displayValue: "3'", value: 180 }, scoringPlay: true, team: { id: "22", displayName: "Málaga" }, participants: [{ athlete: { displayName: "Adrián Niño" } }], text: "Goal! Rayo Vallecano 0, Málaga 1. Adrián Niño scores." },
      { id: "G2", type: { text: "Goal", type: "goal" }, clock: { displayValue: "22'", value: 1320 }, scoringPlay: true, team: { id: "11", displayName: "Rayo Vallecano" }, participants: [{ athlete: { displayName: "Isi Palazón" } }], text: "Goal! Rayo Vallecano 1, Málaga 1. Isi Palazón scores." },
    ],
    videos: [
      { id: "V1", headline: "Adrián Niño slots in the goal for Málaga", duration: 58, originalPublishDate: new Date(NOWV - 35 * 60000).toISOString(), links: { source: { href: "https://espnmedia-cdn.akamaized.net/g1.mp4" } } },
      { id: "V2", headline: "Isi Palazón finds the back of the net for Rayo Vallecano", duration: 55, originalPublishDate: new Date(NOWV - 20 * 60000).toISOString(), links: { source: { href: "https://espnmedia-cdn.akamaized.net/g2.mp4" } } },
      { id: "VR", headline: "Iñaki Williams sees red for bad tackle", duration: 30, originalPublishDate: new Date(NOWV - 18 * 60000).toISOString(), links: { source: { href: "https://espnmedia-cdn.akamaized.net/red.mp4" } } },
      { id: "VS", headline: "Alfonso Herrero makes a nice stop", duration: 25, originalPublishDate: new Date(NOWV - 17 * 60000).toISOString(), links: { source: { href: "https://espnmedia-cdn.akamaized.net/save.mp4" } } },
      { id: "VP", headline: "Alonso: Chelsea are conceding too many goals", duration: 33, originalPublishDate: new Date(NOWV - 15 * 60000).toISOString(), links: { source: { href: "https://espnmedia-cdn.akamaized.net/press.mp4" } } },
      { id: "VH", headline: "Rayo Vallecano vs. Málaga - Game Highlights", duration: 70, originalPublishDate: new Date(NOWV - 10 * 60000).toISOString(), links: { source: { href: "https://espnmedia-cdn.akamaized.net/hl.mp4" } } },
    ],
  };

  const jwMetas = {
    JwHl1234: { title: "Bayern Munich 2-0 Werder Bremen", duration: 123, pubdate: Math.floor((NOWV - 30 * 3600000) / 1000), tags: "LANG_EN,highlights", sources: buildJwSources() },
    JwPr1234: { title: "Kompany: 'We have to find a way'", duration: 83, pubdate: Math.floor((NOWV - 20 * 3600000) / 1000), tags: "LANG_EN,presser", sources: buildJwSources() },
  };
  const downloads = [];
  const sent = [];
  const compressCalls = [];
  const ctxBase = {
    state: st,
    nowMs: NOWV,
    chatId: "@SportNews2300",
    dryRun: false,
    persist: () => { persistCount++; },
    availableMatches: [m],
    availableSummaries: new Map([[String(m.id), summary]]),
    videoOptions: {
      skipExtraEspScoreboards: true,
      limits: { maxGoalsPerRun: 2, goalMinGapMs: 0, goalAfterExclusiveGapMs: 0, exclusiveMinGapMs: 0, exclusiveAfterGoalGapMs: 0 },
      compressAboveBytes: 5000,
      downloadVideo: async (url) => { downloads.push(url); return { ok: true, buffer: makeFakeMp4(20000), bytes: 20000 }; },
      compressVideo: async (buf) => { compressCalls.push(buf.length); return makeFakeMp4(4500); },
      fetchText: async (url) => url.includes("sitemap.xml") ? '<urlset><url><loc>https://www.bundesliga.com/en/bundesliga/news/video-highlights-1</loc></url></urlset>' : '<html>https://cdn.jwplayer.com/videos/JwHl1234.mp4 "mediaId":"JwPr1234"</html>',
      fetchJson: async (url) => {
        const id = url.split("/").pop();
        return jwMetas[id] ? { playlist: [jwMetas[id]] } : null;
      },
      sendVideoFn: async (payload) => { sent.push(payload); return { ok: true, messageId: 5000 + sent.length, method: "sendVideo" }; },
    },
  };
  // استجابة JWPlayer الحقيقية ملفوفة داخل { playlist: [ ... ] }
  ctxBase.videoOptions.fetchJson = async (url) => {
    const id = url.split("/").pop();
    return jwMetas[id] ? { playlist: [jwMetas[id]] } : null;
  };

  const r1 = await runVideoCoverage(ctxBase);
  assert.equal(r1.goalVideosCount, 2, `نُشر فيديوا الهدفين الحقيقيين (نُشر ${r1.goalVideosCount})`);
  assert.equal(r1.exclusiveVideosCount, 1, "نُشر فيديو حصري واحد متنوع");
  assert.equal(sent.length, 3);
  assert.ok(!downloads.some((u) => u.includes("red.mp4") || u.includes("save.mp4") || u.includes("press.mp4")), "لم يُنزّل ولم يُرسل فيديو طرد أو تصدية أو مؤتمر حمراء كهدف!");
  const goalSentCaps = sent.slice(0, 2).map((x) => x.caption).join("\n");
  assert.ok(goalSentCaps.includes("أدريان نينيو") && goalSentCaps.includes("🎬"), "كابشن الفيديو يحمل اسم المسجّل العربي الحقيقي");
  for (const s of sent) {
    assert.ok(Buffer.isBuffer(s.video) && s.video.length === 4500, "الفيديو المرفوع هو النسخة المضغوطة (~4.5KB في الاختبار من 20KB قبل الضغط)!");
    assert.ok(isCleanArabicVideoCaption(s.caption), "كل الكابشنات نظيفة بلا روابط ولا كلمة المصدر");
  }
  assert.equal(st.lastGoalVideoAt, NOWV);
  assert.ok(st.sentVideos["vid:V1"] && st.sentVideos["vid:V2"], "الفيديوهات المُرسلة مسجّلة في الذاكرة");

  const stAfterR1 = JSON.stringify(st);
  // الجولة الثانية قد تكمل فيديو حصرياً من نوع آخر غير منشور (presser)، لكنها لا تعيد أي فيديو هدف نُشر ولا أي فيديو حصري نُشر
  const captionsSentSoFar = sent.map((x) => x.caption);
  const r2 = await runVideoCoverage({ ...ctxBase, nowMs: NOWV + 1000 });
  assert.equal(r2.goalVideosCount, 0, "لا يُعاد فيديو أهداف أُرسل سابقاً حتى مع إيقاف مهلات التباعد!");
  for (const it of r2.items) {
    assert.ok(!captionsSentSoFar.includes(it.previewText), "الفيديو الحصري المرسل في الجولة الثانية جديد لم يُنشر من قبل!");
  }
  // بعد إرسال كل العناصر المتوفرة في البيانات التجريبية (هدفان + ملخص + مؤتمر)، الجولة الثالثة ترسل صفر!
  await runVideoCoverage({ ...ctxBase, nowMs: NOWV + 2000 });
  const totalSentNow = sent.length;
  const r4 = await runVideoCoverage({ ...ctxBase, nowMs: NOWV + 3000 });
  assert.equal(r4.goalVideosCount + r4.exclusiveVideosCount, 0, "بعد استهلاك جميع الفيديوهات المتوفرة لا يُرسل شيء في الجولات التالية (صفر تكرار!)");
  assert.equal(sent.length, totalSentNow);

  // dryRun لا يُنزّل ولا يرسل ولا يغيّر الذاكرة ولا persist
  const stClean = defaultState();
  const snapClean = JSON.stringify(stClean);
  const stStartSent = sent.length;
  const d1 = await runVideoCoverage({
    ...ctxBase,
    state: stClean,
    dryRun: true,
    persist: () => { throw new Error("dryRun must not persist!"); },
    videoOptions: {
      ...ctxBase.videoOptions,
      downloadVideo: async () => { throw new Error("dryRun must not download videos!"); },
      sendVideoFn: async () => { throw new Error("dryRun must not send!"); },
    },
  });
  assert.ok(d1.goalVideosCount >= 1 || d1.exclusiveVideosCount >= 1, "dryRun يعطي معاينة الفيديوهات المقترحة دون تنفيذ");
  assert.equal(JSON.stringify(stClean), snapClean, "state بقي مطابقاً حرفياً في dryRun");
  assert.equal(sent.length, stStartSent);
  assert.ok(persistCount >= 1 && stAfterR1 !== JSON.stringify(defaultState()));
});

await test("الفيديوهات الحصرية تتنوع بالتدوير (ملخص ← مؤتمر ← أهداف مختارة ← تدريب) مع فاصل هادئ ~50–60 دقيقة لا يزعج القناة", async () => {
  const NOW0 = Date.parse("2026-12-20T20:00:00Z");
  const st = defaultState();
  const itemsMeta = {
    BwHl1111: { title: "Bayer Leverkusen 4-1 Eintracht Frankfurt", duration: 123, pubdate: Math.floor((NOW0 - 10 * 3600000) / 1000), tags: "LANG_EN,highlights", sources: buildJwSources() },
    BwPr1111: { title: "Kompany: 'We have to find a way'", duration: 83, pubdate: Math.floor((NOW0 - 10 * 3600000) / 1000), tags: "LANG_EN,presser", sources: buildJwSources() },
    BwGl1111: { title: "Top 5 goals from Matchday 14", duration: 57, pubdate: Math.floor((NOW0 - 10 * 3600000) / 1000), tags: "LANG_EN,goals", sources: buildJwSources() },
    BwTr1111: { title: "Saibari back training", duration: 45, pubdate: Math.floor((NOW0 - 10 * 3600000) / 1000), tags: "training", sources: buildJwSources() },
  };
  // ضبط أحجام MP4 داخل sources لهذه المعرفات حتى لا يتعارض الرابط مع id
  for (const [k, mObj] of Object.entries(itemsMeta)) {
    mObj.sources = mObj.sources.map((s) => ({ ...s, file: String(s.file).replace("TestId", k) }));
  }
  const seenKinds = [];
  let tNow = NOW0;
  for (let run = 0; run < 4; run++) {
    tNow = NOW0 + run * 3.2 * 3600000; // نبضات متباعدة بأكثر من 3 ساعات حسب السقف الافتراضي
    const r = await runVideoCoverage({
      state: st, nowMs: tNow, chatId: "@SportNews2300", dryRun: false, persist: () => {},
      videoOptions: {
        skipGoals: true,
        downloadVideo: async () => ({ ok: true, buffer: makeFakeMp4(8000), bytes: 8000 }),
        fetchText: async (url) => url.includes("sitemap.xml") ? "<urlset></urlset>" : 'https://cdn.jwplayer.com/videos/BwHl1111.mp4 "mediaId":"BwPr1111" "mediaId":"BwGl1111" "mediaId":"BwTr1111"',
        fetchJson: async (url) => itemsMeta[url.split("/").pop()] ? { playlist: [itemsMeta[url.split("/").pop()]] } : null,
        sendVideoFn: async () => ({ ok: true, messageId: run + 1, method: "sendVideo" }),
      },
    });
    assert.equal(r.exclusiveVideosCount, 1, `الجولة ${run + 1} نشرت فيديو حصرياً واحداً`);
    seenKinds.push(r.items[0].videoKind);
  }
  assert.equal(new Set(seenKinds).size, 4, `أربعة أنواع مختلفة متتالية بلا رتابة: ${seenKinds.join(",")}`);

  // جولة قريبة بعد 10 دقائق فقط من آخر فيديو حصري: الفاصل الافتراضي (~ساعة) يمنع الإزعاج!
  const rSoon = await runVideoCoverage({
    state: st, nowMs: tNow + 10 * 60000, chatId: "@SportNews2300", dryRun: false, persist: () => {},
    videoOptions: { skipGoals: true },
  });
  assert.equal(rSoon.exclusiveVideosCount, 0, "لا فيديو حصري مبكر قبل مرور فاصل الـ50 دقيقة!");
});

await test("ذاكرة الفيديوهات sentVideos ووقت آخر فيديو تُدمج ولا تضيع وpruneState يحذف ما مضى عليه 14 يوماً فقط", () => {
  const t1 = Date.now() - 2 * 24 * 3600 * 1000;
  const t2 = Date.now() - 1 * 24 * 3600 * 1000;
  const a = { sentVideos: { "vid:1": t1, "jw:abc": t1 - 5000 }, lastGoalVideoAt: t1, lastExclusiveVideoAt: t2, lastVideoKind: "presser" };
  const b = { sentVideos: { "vid:1": t1 + 5000, "vid:2": t2 }, lastGoalVideoAt: t1 + 2000, lastExclusiveVideoAt: 0, lastVideoKind: "highlight" };
  const m = mergeStates(a, b);
  assert.equal(m.sentVideos["vid:1"], t1 + 5000);
  assert.equal(m.sentVideos["vid:2"], t2);
  assert.equal(m.lastGoalVideoAt, t1 + 2000);
  assert.equal(m.lastExclusiveVideoAt, t2);
  assert.equal(a.sentVideos["vid:1"], t1, "الكائن الأصلي لم يُغيّر");

  const old = Date.now() - 15 * 24 * 3600 * 1000;
  m.sentVideos["old"] = old;
  pruneState(m, Date.now());
  assert.equal(m.sentVideos.old, undefined, "حُذف معرّف قديم >14 يوماً");
  assert.ok(m.sentVideos["vid:1"] && m.sentVideos["vid:2"], "بقيت المعرّفات الحديثة");
});

await test("تكامل runAutopost الحقيقي عبر global.fetch وهمي: فيديو هدف يرفع Multipart FormData بملف أصلي ولا يكرر، ولو فشل التنزيل تبقى الأخبار والأهداف النصية تعمل!", async () => {
  const NOWE = NOW + 10 * 24 * 3600 * 1000; // وقت بعيد لعدم تعارض أي ذاكرة سابقة
  const startMs = NOWE - 50 * 60000;
  const ymd = new Date(startMs).toISOString().slice(0, 10).replace(/-/g, "");
  const ev = {
    id: "ESP777", date: new Date(startMs).toISOString(),
    status: { type: { state: "in", shortDetail: "48'" } },
    competitions: [{ competitors: [
      { homeAway: "home", score: "0", team: { id: "201", displayName: "Rayo Vallecano" } },
      { homeAway: "away", score: "1", team: { id: "202", displayName: "Málaga" } },
    ] }],
  };
  const espnFixtures = {
    scoreboards: { [`esp.1:${ymd}`]: { events: [ev] } },
    summaries: {
      ESP777: {
        header: { competitions: [{ status: { type: { state: "in" } }, competitors: [
          { homeAway: "home", score: "0", team: { id: "201" } },
          { homeAway: "away", score: "1", team: { id: "202" } },
        ] }] },
        keyEvents: [{ id: "K777", type: { text: "Goal", type: "goal" }, clock: { displayValue: "3'", value: 180 }, scoringPlay: true, team: { id: "202", displayName: "Málaga" }, participants: [{ athlete: { displayName: "Adrián Niño" } }], text: "Goal! Rayo Vallecano 0, Málaga 1. Adrián Niño scores." }],
        videos: [
          { id: "CLIP777", headline: "Adrián Niño slots in the goal for Málaga", duration: 58, originalPublishDate: new Date(NOWE - 30 * 60000).toISOString(), links: { source: { href: "https://espnmedia-cdn.akamaized.net/test777.mp4" } } },
        ],
      },
    },
  };

  const calls = [];
  const origFetch = globalThis.fetch;
  process.env.TELEGRAM_BOT_TOKEN = "fake-token-esp";
  globalThis.fetch = async (url, init) => {
    const method = String(url).split("/").pop();
    const entry = { url: String(url), method, form: init?.body instanceof FormData ? init.body : null, json: null };
    if (!entry.form && init?.body && typeof init.body === "string") entry.json = JSON.parse(init.body);
    calls.push(entry);
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: calls.length + 1000 } }) };
  };

  try {
    const stFile = path.join(tmpRoot, `video-int-${Date.now()}.json`);
    const r1 = await runAutopost({
      mode: "news", rssItems: [], fetchBodies: false, includeStatements: false, enableMatches: true, enableVideos: true, skipMatchCoverage: true,
      maxNews: 1, nowMs: NOWE, stateFile: stFile, espnFixtures, matchLeagues: [{ slug: "esp.1", nameAr: "الدوري الإسباني (ليغا)", shortAr: "الدوري الإسباني", priority: 99 }],
      videoOptions: {
        limits: { maxGoalsPerRun: 1, goalMinGapMs: 0, exclusiveMinGapMs: 999 * 3600 * 1000 },
        skipExclusive: true,
        skipExtraEspScoreboards: true,
        compressAboveBytes: 5000,
        downloadVideo: async () => ({ ok: true, buffer: makeFakeMp4(20000), bytes: 20000 }),
        compressVideo: async () => makeFakeMp4(4000),
      },
    });
    const videoCalls = calls.filter((c) => c.method === "sendVideo");
    assert.equal(videoCalls.length, 1, "أُرسل فيديو هدف واحد عبر sendVideo الفعلي!");
    assert.ok(videoCalls[0].form instanceof FormData, "وصل تيليجرام Multipart FormData");
    assert.ok(videoCalls[0].form.get("video").size === 4000, "الملف المرفوع هو البايتات المضغوطة (Blob) لا رابط MP4 خارجي!");
    const capInFd = String(videoCalls[0].form.get("caption"));
    assert.ok(capInFd.includes("أدريان نينيو") && capInFd.includes("هدف"), "كابشن الفيديو في الحقل الفعلي لرسالة Telegram");
    assert.equal(r1.goalVideosCount, 1);

    // الجولة الثانية بنفس stateFile: لا إعادة لنفس فيديو الهدف (حتى لو محا وقتاً لاحقاً)
    const r2 = await runAutopost({
      mode: "news", rssItems: [], fetchBodies: false, includeStatements: false, enableVideos: true, skipMatchCoverage: true,
      maxNews: 1, nowMs: NOWE + 20 * 60000, stateFile: stFile, espnFixtures, matchLeagues: [{ slug: "esp.1", nameAr: "الدوري الإسباني (ليغا)", shortAr: "الدوري الإسباني", priority: 99 }],
      videoOptions: {
        limits: { maxGoalsPerRun: 1, goalMinGapMs: 0, exclusiveMinGapMs: 999 * 3600 * 1000 },
        skipExclusive: true,
        skipExtraEspScoreboards: true,
        compressAboveBytes: 5000,
        downloadVideo: async () => ({ ok: true, buffer: makeFakeMp4(20000), bytes: 20000 }),
        compressVideo: async () => makeFakeMp4(4000),
      },
    });
    assert.equal(r2.goalVideosCount, 0, "الذاكرة المحفوظة في stateFile منعت تكرار فيديو الهدف!");

    // فشل تنزيل فيديو هدف جديد لا يوقف نشر الأخبار ولا يرمي استثناءً
    const stateFailCheck = defaultState();
    const mObj = { id: "Mfail", slug: "esp.1", leagueNameAr: "الدوري الإسباني (ليغا)", leagueShortAr: "الدوري الإسباني", kickoffMs: NOWE, state: "in", home: { id: "1", ar: "ريال مدريد", raw: "Real Madrid", score: 1 }, away: { id: "2", ar: "برشلونة", raw: "Barcelona", score: 0 } };
    const sumFail = {
      keyEvents: [{ id: "KF", type: { text: "Goal", type: "goal" }, clock: { displayValue: "12'", value: 720 }, scoringPlay: true, team: { id: "1", displayName: "Real Madrid" }, participants: [{ athlete: { displayName: "Vinicius Junior" } }], text: "Goal! Real Madrid 1, Barcelona 0." }],
      videos: [{ id: "VF", headline: "Vinicius Junior slots in the goal for Real Madrid", duration: 50, originalPublishDate: new Date(NOWE + 15 * 60000).toISOString(), links: { source: { href: "https://cdn.example/vf.mp4" } } }],
    };
    const rf = await runVideoCoverage({
      state: stateFailCheck, nowMs: NOWE + 20 * 60000, chatId: "@SportNews2300", dryRun: false, persist: () => {},
      availableMatches: [mObj], availableSummaries: new Map([[mObj.id, sumFail]]),
      videoOptions: {
        skipExclusive: true,
        skipExtraEspScoreboards: true,
        limits: { goalMinGapMs: 0, goalAfterExclusiveGapMs: 0 },
        downloadVideo: async () => ({ ok: false, error: "network-down" }),
      },
    });
    assert.equal(rf.goalVideosCount, 0);
    assert.equal(stateFailCheck.lastGoalVideoAt, 0, "فشل التنزيل لم يستهلك حصة الوقت ولم يُسجّل هدفاً مرسلاً");
    assert.deepEqual(stateFailCheck.sentVideos, {});
  } finally {
    globalThis.fetch = origFetch;
    delete process.env.TELEGRAM_BOT_TOKEN;
  }
});


await test("ملخصات مباريات الليغا «Game Highlights» من summary.videos تُنشر كفيديو حصري ملخصاً للمباراة (بالنوادي والنتيجة فقط بلا ذكر لاعب) وتُحفظ في الذاكرة", async () => {
  const NOWH = Date.parse("2026-12-22T20:00:00Z");
  const st = defaultState();
  const m = {
    id: "M777", slug: "esp.1", leagueNameAr: "الدوري الإسباني (ليغا)", leagueShortAr: "الدوري الإسباني",
    kickoffMs: NOWH - 24 * 3600 * 1000, state: "post",
    home: { id: "11", ar: "أتلتيك بيلباو", raw: "Athletic Club", score: 1 },
    away: { id: "22", ar: "ريال بيتيس", raw: "Real Betis", score: 2 },
  };
  const sum = {
    keyEvents: [],
    videos: [
      { id: "HL999", headline: "Athletic Club vs. Real Betis - Game Highlights", duration: 69, originalPublishDate: new Date(NOWH - 21 * 3600 * 1000).toISOString(), links: { source: { href: "https://espnmedia-cdn.akamaized.net/espn/media/16x9/wsc/hl.mp4" } } },
      { id: "PR999", headline: "Alonso: Chelsea are conceding too many goals from small chances", duration: 33, originalPublishDate: new Date(NOWH - 20 * 3600 * 1000).toISOString(), links: { source: { href: "https://espnmedia-cdn.akamaized.net/espn/media/common/pr.mp4" } } },
    ],
  };
  const sent = [];
  const r1 = await runVideoCoverage({
    state: st, nowMs: NOWH, chatId: "@SportNews2300", dryRun: false, persist: () => {},
    availableMatches: [m], availableSummaries: new Map([[m.id, sum]]),
    videoOptions: {
      skipGoals: true,
      skipExtraEspScoreboards: true,
      limits: { exclusiveMinGapMs: 0, exclusiveAfterGoalGapMs: 0 },
      fetchText: async () => "<urlset></urlset>",
      fetchJson: async () => null, // لا شيء من JWPlayer — نريد أن نثبت أن مصدر ESPN وحده كفيل!
      downloadVideo: async (url) => {
        assert.ok(!url.includes("pr.mp4"), "مؤتمر ألونسو فيه كلمة goals لم يُختر كملخص مباراة!");
        return { ok: true, buffer: makeFakeMp4(45000), bytes: 45000 };
      },
      compressAboveBytes: 30000,
      compressVideo: async (buf) => { assert.equal(buf.length, 45000); return makeFakeMp4(8000); },
      sendVideoFn: async (p) => { sent.push(p); return { ok: true, messageId: 1, method: "sendVideo" }; },
    },
  });
  assert.equal(r1.exclusiveVideosCount, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].video.length, 8000, "ضُغط ملخص 45KB (محاكاة للملف الثقيل) إلى 8KB قبل الرفع!");
  assert.ok(sent[0].caption.includes("ملخص مباراة بالفيديو") && sent[0].caption.includes("أتلتيك بيلباو") && sent[0].caption.includes("1 - 2"));
  assert.ok(!sent[0].caption.includes("ألونسو") && isCleanArabicVideoCaption(sent[0].caption));
  assert.ok(st.sentVideos["vid:HL999"], "حُفظ مفتاح الفيديو في ذاكرة القناة فلا يتكرر");

  const r2 = await runVideoCoverage({
    state: st, nowMs: NOWH + 4 * 3600 * 1000, chatId: "@SportNews2300", dryRun: false, persist: () => {},
    availableMatches: [m], availableSummaries: new Map([[m.id, sum]]),
    videoOptions: { skipGoals: true, fetchText: async () => "<urlset></urlset>", fetchJson: async () => null },
  });
  assert.equal(r2.exclusiveVideosCount, 0, "لا يعيد نشر نفس ملخص اللقاء!");
});


await test("نافذة الليغا الحقلية (~42 ساعة بعد مباراة الأحد 20 ديسمبر): يجلب تلقائياً جدول يوم قبل الأمس D-2 عبر fetchEspnJson وينشر هدف Mbappé الحقيقي بمسجّله ودقيقة 65'", async () => {
  // الوقت: الثلاثاء 22 ديسمبر 2026 الساعة 12:15 UTC (= 13:15 بتوقيت الجزائر) — مطابق للحالة الفعلية اليوم!
  const NOWD = Date.parse("2026-12-22T12:15:00Z");
  const st = defaultState();
  // دون جمعة/سبت جديدة (كما كانت حالة الدوريات اليوم: بيانات جدول الأمس واليوم لا تحوي أهداف الأحد!)
  const reqUrls = [];
  const fetchEspnJsonMock = async (url) => {
    reqUrls.push(url);
    if (url.includes("scoreboard?dates=")) {
      if (url.includes("dates=20261220") || url.includes("dates=20261221")) {
        // لو dates=20261220 يعيد مباراة Real Madrid vs Getafe (أو 20261221 حسب توقيت الجزائر UTC+1 — الأحد 20 ديسمبر بالجزائر 20 ديسمبر)
        if (!url.includes("dates=20261220")) return { events: [] };
        return {
          events: [
            {
              id: "RM777",
              date: "2026-12-20T20:00:00Z", // الساعة 21:00 بتوقيت الجزائر يوم الأحد 20 ديسمبر => ymd بالجزائر 20261220!
              status: { type: { state: "post", shortDetail: "FT" } },
              competitions: [{ competitors: [
                { homeAway: "home", score: "2", team: { id: "90", displayName: "Real Madrid" } },
                { homeAway: "away", score: "0", team: { id: "91", displayName: "Getafe" } },
              ] }],
            },
          ],
        };
      }
      return { events: [] };
    }
    if (url.includes("summary?event=RM777") || url.includes("event=RM777")) {
      return {
        keyEvents: [{ id: "EVMB", type: { text: "Goal", type: "goal" }, clock: { displayValue: "65'", value: 3900 }, scoringPlay: true, team: { id: "90", displayName: "Real Madrid" }, participants: [{ athlete: { displayName: "Kylian Mbappé" } }], text: "Goal! Real Madrid 2, Getafe 0. Kylian Mbappé." }],
        videos: [{ id: "VMB", headline: "Kylian Mbappé scores in the 65'", duration: 63, originalPublishDate: "2026-12-20T21:32:13Z", links: { source: { href: "https://espnmedia-cdn.akamaized.net/espn/media/16x9/wsc/mbappe.mp4" } } }],
      };
    }
    return null;
  };

  const sent = [];
  const r = await runVideoCoverage({
    state: st, nowMs: NOWD, chatId: "@SportNews2300", dryRun: false, persist: () => {},
    availableMatches: [], availableSummaries: new Map(),
    matchLeagues: [{ slug: "esp.1", nameAr: "الدوري الإسباني (ليغا)", shortAr: "الدوري الإسباني", priority: 99 }],
    fetchEspnJson: fetchEspnJsonMock,
    videoOptions: {
      skipExclusive: true,
      limits: { goalMinGapMs: 0, goalAfterExclusiveGapMs: 0 },
      downloadVideo: async () => ({ ok: true, buffer: makeFakeMp4(10000), bytes: 10000 }),
      sendVideoFn: async (p) => { sent.push(p); return { ok: true, messageId: 88, method: "sendVideo" }; },
    },
  });
  assert.ok(reqUrls.some((u) => u.includes("dates=20261220")), "طلب جدول مباريات الأحد 20261220 لإحضار أهدافه الحديثة!");
  assert.equal(r.goalVideosCount, 1, "نُشر فيديو هدف مبابي (~40 ساعة بعد نشره ولكنه من الجولة الحالية)!");
  assert.ok(sent[0].caption.includes("مبابي") && sent[0].caption.includes("65'") && sent[0].caption.includes("ريال مدريد"), `كابشن عربي صحيح للمسجّل والدقيقة: ${sent[0].caption}`);
  assert.ok(st.sentVideos["vid:VMB"], "حُفظ فيديو المقطع VMB في الذاكرة فلا يُعاد!");
});


/* ═════════════ اختبارات خدمة «البث المباشر الرسمي والمجاني» (بلا أي شبكة حقيقية ولا رسائل تجريبية) ═════════════ */

function ytPageFromData(initialData) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>var ytInitialData = ${JSON.stringify(initialData)};</script></body></html>`;
}

function channelCardsHtml(items) {
  // عناصر خام لصفحة /streams أو /live تحتوي مرشحين أو فيديوهات قديمة
  return ytPageFromData({
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [{ tabRenderer: { content: { richGridRenderer: { contents: items.map((it) => ({ richItemRenderer: { content: it } })) } } } }],
      },
    },
  });
}

function liveVideoRenderer(id, ownerId, ownerName, title, opts = {}) {
  const badges = opts.upcoming
    ? [{ metadataBadgeRenderer: { style: "BADGE_STYLE_TYPE_UPCOMING", label: "مجدول" } }]
    : opts.live === false
      ? []
      : [{ metadataBadgeRenderer: { icon: { iconType: "LIVE" }, style: "BADGE_STYLE_TYPE_LIVE_NOW", label: "مباشر" } }];
  const vr = {
    videoId: id,
    title: { runs: [{ text: title }] },
    ownerText: { runs: [{ text: ownerName, navigationEndpoint: { browseEndpoint: { browseId: ownerId } } }] },
    badges,
  };
  if (opts.upcoming) {
    vr.upcomingEventData = { startTime: "1790000000" };
    vr.viewCountText = { runs: [{ text: "sẽ bắt đầu / سيبدأ البث قريباً" }] };
  } else if (opts.live !== false) {
    vr.viewCountText = { runs: [{ text: "850" }, { text: " يشاهدون الآن" }] };
  } else {
    vr.lengthText = { simpleText: "1:45:10" };
    vr.publishedTimeText = { simpleText: "تم البث أمس" };
  }
  return { videoRenderer: vr };
}

function searchLiveHtml(renderers) {
  return ytPageFromData({
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [{ itemSectionRenderer: { contents: renderers } }],
          },
        },
      },
    },
  });
}

function mockFetchFromRoutes(routes, urlLog) {
  return async (url) => {
    const u = String(url);
    if (urlLog) urlLog.push(u);
    for (const [pattern, body] of routes) {
      const hit = typeof pattern === "function" ? pattern(u) : u.includes(pattern);
      if (hit) {
        const payload = typeof body === "function" ? body(u) : body;
        if (payload instanceof Error) throw payload;
        return { ok: true, status: 200, url: u, text: async () => String(payload) };
      }
    }
    return { ok: false, status: 404, url: u, text: async () => "" };
  };
}

await test("البث الرسمي المباشر: مرشّح العناوين يقبل المباريات الحقيقية ويرفض نشرات EPTV والاستوديوهات والملخصات والمحاكاة وWatchalong والـNo Footage", () => {
  const good = [
    "مباشر | شباب بلوزداد ضد شبيبة القبائل — الرابطة الأولى",
    "مباراة مولودية الجزائر ووفاق سطيف بث مباشر",
    "LIVE: MC Alger vs JS Saoura | CAF Champions League",
    "مباشر: الجزائر vs بوركينا فاسو - تصفيات كأس أمم إفريقيا",
    "CAF CONFEDERATION CUP LIVE: USM Alger vs CS Sfaxien",
  ];
  for (const t of good) {
    assert.equal(classifyOfficialLiveTitle(t).ok, true, `يجب قبول عنوان المباراة الحقيقي: ${t}`);
  }

  const bad = [
    "نشرة أخبار - الحادية عشر | 22-12-2026",
    "صباح الإخبارية | بث مباشر",
    "موجز أخبار الساعة",
    "بث مباشر | النشرة الرئيسة للتلفزيون الجزائري",
    "Match Highlights USM Alger 2-2 CS Sfaxien | CAF TV",
    "ملخص مباراة مولودية الجزائر وشبيبة القبائل",
    "إعادة مباراة ... بث مباشر المباراة كاملة",
    "برنامج ضربة البداية — استوديو الجولة 13 مباشر",
    "مباشر استوديو مباراة شباب بلوزداد ضد شبيبة القبائل — برنامج تحليلي",
    "🔥 بث مباشر | الترجي التونسي × الترجي الجرجيسي 🔴⚽ تحليل مباشر وتفاعل مع المباراة LIVE",
    "Chelsea vs Aston Villa LIVE | English Premier League 2026-27 | Live Football Updates | Watchalong",
    "LIVE: Munhumutapa Cup FINAL | Scottland v FC Platinum | Score & Stats (No Match Footage)",
    "بث مباشر - ستوديو 93.7 لتغطية مباريات الدوري",
    "مباراة مولودية الجزائر vs وفاق سطيف — محاكاة PES eFootball",
    "LIVE Football Match simulation PES 2026",
    "🔴 LIVE - PREMIER FOOTBALL SHOW! 🔴 Supa Strikas TOP OF THE LEAGUE ⚽ Soccer Marathon",
    "مؤتمر صحفي للمدرب قبل مباراة الجزائر وزامبيا",
    "الحصة التدريبية للمنتخب الوطني استعداداً للمباراة",
    "مسلسل الدراما الجزائرية حلقة 12 — مباشر",
  ];
  for (const t of bad) {
    assert.equal(classifyOfficialLiveTitle(t).ok, false, `يجب رفض المحتوى غير المباراة: ${t}`);
  }
});

await test("البث الرسمي المباشر: فخ watch المحجوب (LOGIN_REQUIRED مع isLive:true جانبية) والفيديوهات المسجلة وUpcoming لا ينشرون شيئاً أبداً", async () => {
  // 1) صفحة /live لقناة EPTV عندما لا تبث: تحتوي videoId لفيديوهات قديمة (كما ظهر CIS7VyRNOlY في المسبار F)
  const tv1 = OFFICIAL_LIVE_SOURCES.find((s) => s.key === "eptv-tv1");
  const notLivePage = channelCardsHtml([
    { videoRenderer: { videoId: "OldMatchRec1", title: { simpleText: "مباراة شبيبة القبائل ومولودية سابقة" }, lengthText: { simpleText: "1:32:40" }, publishedTimeText: { simpleText: "تم البث قبل 3 سنوات" } } },
    { lockupViewModel: { contentId: "OldLiveVid02", metadata: { lockupMetadataViewModel: { title: { content: "برنامج أخبار التلفزيون" } } } } },
  ]);
  const cands = extractOfficialPageCandidates(notLivePage, tv1.liveUrls[0], tv1.channelIds);
  assert.equal(cands.length, 0, "الفيديوهات المسجلة ذات المدة ونشرات البرامج لا تدخل مرشحي الفحص إطلاقاً");

  // 2) صفحة تحاكي محتوى مقصوصاً يحتوي "playabilityStatus":"LOGIN_REQUIRED" و"isLive":true من فيديو مقترح لقناة مقرصنة
  const trapHtml = searchLiveHtml([
    // الفيديو المطلوب موجود لكنه فيديو مسجل قديم أو إعادة (live: false)
    liveVideoRenderer("MatchRec999", tv1.channelIds[0], "EPTV TV1", "مباراة مباشرة ضد نجم بن عكنون", { live: false }),
  ]) + `"playabilityStatus":{"status":"LOGIN_REQUIRED","reason":"يُرجى تسجيل الدخول لتأكيد أنك لست روبوت"}},"isLive":true,"videoId":"PirateLive999"`;

  const itemsTv1 = tv1.channelIds[0];
  const found = extractLiveVideoRenderers(trapHtml, tv1.channelIds).filter((x) => x.videoId === "MatchRec999");
  assert.equal(found.length, 0, "وجود isLive:true في HTML العام لا يقبل فيديو مسجلاً حتى لو اسمه فيه مباشرة");

  // 3) فحص متكامل عبر runAutopost: كل الأصناف المرفوضة في جولات متتالية لا تُرسل أي رسالة لتيليجرام
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "ol-refuse-"));
  const stFile = path.join(stateDir, "state.json");
  const origFetch = globalThis.fetch;
  const origToken = process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_BOT_TOKEN = "fake-token-live-tests";
  const tgMessages = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("api.telegram.org")) {
      tgMessages.push(init && init.body ? JSON.parse(init.body) : {});
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: tgMessages.length } }) };
    }
    throw new Error("Unexpected external fetch: " + u);
  };

  try {
    // أربع قنوات رسمية لكل منها مرشح يحمل كلمة «مباراة» لكن الفحص الحقيقي يرفضه لسبب مختلف:
    const sources = [
      { key: "s-news", priority: 1, labelAr: "قناة أ", channelIds: ["UC000000000000000001"], liveUrls: ["https://yt.test/a/live"] },
      { key: "s-replay", priority: 2, labelAr: "قناة ب", channelIds: ["UC000000000000000002"], liveUrls: ["https://yt.test/b/live"] },
      { key: "s-upcoming", priority: 3, labelAr: "قناة ج", channelIds: ["UC000000000000000003"], liveUrls: ["https://yt.test/c/live"] },
      { key: "s-pirate-title", priority: 4, labelAr: "قناة د", channelIds: ["UC000000000000000004"], liveUrls: ["https://yt.test/d/live"] },
      { key: "s-studio-title", priority: 5, labelAr: "قناة هـ", channelIds: ["UC000000000000000005"], liveUrls: ["https://yt.test/e/live"] },
    ];
    const ids = {
      news: "VidNewsLive01",
      replay: "VidReplayLive",
      upcoming: "VidUpcomingL1",
      pirate: "VidPirateCopy",
      studio: "VidStudioTalk",
    };
    // نتأكد أن أطوال المعرفات 11 حرفاً بالضبط كي لا يتعارض مع التحقق الصارم
    for (const k of Object.keys(ids)) ids[k] = (ids[k] + "Z").slice(0, 11);

    const officialFetch = mockFetchFromRoutes([
      ["yt.test/a/live", channelCardsHtml([{ videoId: ids.news, title: { simpleText: "نشرة أخبار المباريات مباشر" } }])],
      ["yt.test/b/live", channelCardsHtml([{ videoId: ids.replay, title: { simpleText: "مباشر: إعادة مباراة سابقة ضد فريق" } }])],
      ["yt.test/c/live", channelCardsHtml([{ videoId: ids.upcoming, title: { simpleText: "مباشر مباراة الفريقين القادمة" } }])],
      ["yt.test/d/live", channelCardsHtml([{ videoId: ids.pirate, title: { simpleText: "مباشر مباراة حية" } }])],
      ["yt.test/e/live", channelCardsHtml([{ videoId: ids.studio, title: { simpleText: "مباشر مباراة القمة تحليل استوديو" } }])],
      // نتائج بحث الفحص الثانوي:
      [`search_query=${ids.replay}`, searchLiveHtml([liveVideoRenderer(ids.replay, "UC000000000000000002", "قناة ب", "مباراة أضد فريق ضد آخر", { live: false })])],
      [`search_query=${ids.upcoming}`, searchLiveHtml([liveVideoRenderer(ids.upcoming, "UC000000000000000003", "قناة ج", "مباراة ضد فريق — مجدولة", { upcoming: true })])],
      // الفيديو موجود وحقيقي على يوتيوب لكنه من قناة مقرصنة متطفلة بمعرف channelId ليس قناة المصدر الرسمي!
      [`search_query=${ids.pirate}`, searchLiveHtml([liveVideoRenderer(ids.pirate, "UCpirate99999999999", "قناة قرصنة متطفلة", "مباشر مباراة حية ضد أخرى")])],
      [`search_query=${ids.studio}`, searchLiveHtml([liveVideoRenderer(ids.studio, "UC000000000000000005", "قناة هـ", "بث مباشر استوديو: الفريقان ضد التحليل — حلقة الاستوديو")])],
    ]);

    const r = await runAutopost({
      mode: "auto", maxNews: 1, rssItems: [], nowMs: NOW + 5000, stateFile: stFile,
      skipMatchCoverage: true, skipVideos: true, enableOfficialLive: true, officialLiveSources: sources, officialLiveFetch: officialFetch,
    });
    assert.equal(r.officialLiveCount, 0, "لا واحد من نشرة أخبار / إعادة مسجلة / بث مجدول / قناة غير رسمية / استوديو يُنشر!");
    assert.equal(tgMessages.length, 0, "صفر رسائل أُرسلت لتيليجرام لهذه المواد المرفوضة!");
  } finally {
    globalThis.fetch = origFetch;
    process.env.TELEGRAM_BOT_TOKEN = origToken;
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
});

await test("البث الرسمي المباشر: ينشر رابط المباراة الرسمي فعلياً عبر runAutopost مع تعطيل المعاينة ولا يكرره ويحترم dryRun وحد المنشورات", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ol-publish-"));
  const stFile = path.join(tmp, "state.json");
  const origFetch = globalThis.fetch;
  const origToken = process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_BOT_TOKEN = "fake-token-ol-send";
  const tgSends = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("api.telegram.org")) {
      tgSends.push(init && init.body ? JSON.parse(init.body) : {});
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 4242 + tgSends.length } }) };
    }
    throw new Error("Forbidden fetch from tests: " + u);
  };

  const srcTv1 = OFFICIAL_LIVE_SOURCES.find((s) => s.key === "eptv-tv1");
  const srcFifa = OFFICIAL_LIVE_SOURCES.find((s) => s.key === "fifa");
  // استخدام قناتين فقط للاختبار: TV1 و FIFA، وكلتاهما تبثان الآن
  const onlySources = [srcTv1, srcFifa];
  const id1 = "MCAAbCD1234".slice(0, 11); // 11 حرفاً
  const id2 = "FIFAxYZ9876".slice(0, 11); // 11 حرفاً

  const routes = [
    // روابط TV1 فيها مرشح البث الحي إضافة إلى فيديو قديم بنفس طابور يجب تجاهله
    [`channel/${srcTv1.channelIds[0]}/live`, channelCardsHtml([
      { videoRenderer: { videoId: id1, title: { simpleText: "مباشر | شباب بلوزداد ضد شبيبة القبائل" }, badges: [{ metadataBadgeRenderer: { icon: { iconType: "LIVE" }, style: "BADGE_STYLE_TYPE_LIVE_NOW", label: "مباشر" } }] } },
    ])],
    [`channel/${srcTv1.channelIds[0]}/streams`, channelCardsHtml([])],
    [`channel/${srcFifa.channelIds[0]}/live`, channelCardsHtml([
      { videoId: id2, title: { simpleText: "LIVE: Test National Team vs Rivals" } },
    ])],
    [`channel/${srcFifa.channelIds[0]}/streams`, channelCardsHtml([])],
    [`search_query=${encodeURIComponent(id1)}`, searchLiveHtml([liveVideoRenderer(id1, srcTv1.channelIds[0], "EPTV TV1 - القناة الأولى التلفزيون الجزائري", "بث مباشر: شباب بلوزداد ضد شبيبة القبائل — الجولة 13")])],
    [`search_query=${encodeURIComponent(id2)}`, searchLiveHtml([liveVideoRenderer(id2, srcFifa.channelIds[0], "FIFA", "LIVE: National Team vs Rivals — Football Match")])],
  ];
  const officialFetch = mockFetchFromRoutes(routes);

  try {
    const common = {
      mode: "auto", maxNews: 1, rssItems: [], nowMs: NOW + 10000, stateFile: stFile,
      skipMatchCoverage: true, skipVideos: true, enableOfficialLive: true, officialLiveSources: onlySources, officialLiveFetch: officialFetch,
    };

    // جولة أولى (فعلية لكن عبر telegramApi المسجَّل فوقيّاً) -> منشور واحد فقط رغم وجود بثين حيين على قناتين مختلفتين!
    const r1 = await runAutopost({ ...common });
    assert.equal(r1.officialLiveCount, 1, "ينشر منشور بث رسمي واحداً في الجولة الأولى حسب الأولوية");
    assert.equal(tgSends.length, 1, "أُرسلت رسالة واحدة فقط لتيليجرام");
    assert.ok(tgSends[0].text.includes(`https://www.youtube.com/watch?v=${id1}`), "الرسالة تحمل رابط المباراة المباشر على يوتيوب الرسمي");
    assert.ok(tgSends[0].text.includes("شباب بلوزداد") && tgSends[0].text.includes("شبيبة القبائل"), "يذكر عنوان المباراة الفعلي الحقيقي فقط");
    assert.ok(tgSends[0].text.includes("القناة الأولى الجزائرية"), "يذكر اسم القناة الرسمية الناقلة بوضوح");
    assert.equal(tgSends[0].link_preview_options?.is_disabled, true, "معاينة الرابط معطّلة (disablePreview) فلا يُرسل فيديو مضمّن");

    const stAfter1 = JSON.parse(fs.readFileSync(stFile, "utf8"));
    assert.ok(stAfter1.officialLive[`yt:${id1}`], "حُفظ معرّف البث المنشور في الذاكرة بعد نجاح الإرسال");

    // جولة ثانية بنفس stateFile: البث id1 المنشور لا يُعاد أبداً (وقد يُنشر البث الآخر المختلف id2 لأول مرة حسب الأولوية)
    const r2 = await runAutopost({ ...common, nowMs: NOW + 610000 });
    const newTexts = tgSends.slice(1).map((m) => String(m.text || ""));
    assert.ok(!newTexts.some((t) => t.includes(`watch?v=${id1}`)), "البث الذي نُشر في الجولة الأولى لا يتكرر أبداً!");
    assert.ok(r2.officialLiveCount <= 1);

    // جولة ثالثة: جميع البثوث التي أُرسلت من قبل (الأول ثم الثاني) محفوظة في الذاكرة فلا يُعاد أي منها نهائياً
    const countBeforeR3 = tgSends.length;
    const r3 = await runAutopost({ ...common, nowMs: NOW + 1220000 });
    assert.equal(r3.officialLiveCount, 0, "الجولة الثالثة لا تنشر أي بث أُرسل مسبقاً");
    assert.equal(tgSends.length, countBeforeR3, "صفر رسائل بث مكررة في القناة!");

    // اختبار dryRun عبر runOfficialLiveCoverage مباشرة مع حفظ لقطات الذاكرة: يُحسب للمعاينة ولا يعدّل state نهائياً
    const dryState = defaultState();
    const snap = JSON.stringify(dryState);
    let dryPublishCalled = 0;
    const rd = await runOfficialLiveCoverage(
      { state: dryState, nowMs: NOW + 20000, chatId: "@SportNews2300", dryRun: true, persist: () => {} },
      {
        sources: onlySources,
        fetchImpl: officialFetch,
        publishFn: async (post, opts) => { dryPublishCalled++; return { ok: true, messagesSent: 0, method: "dry-run" }; },
      }
    );
    assert.ok(rd.count >= 1, "في dryRun تُعرف المباريات الحية للمعاينة");
    assert.equal(JSON.stringify(dryState), snap, "dryRun لم يعدّل state إطلاقاً");
  } finally {
    globalThis.fetch = origFetch;
    process.env.TELEGRAM_BOT_TOKEN = origToken;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

await test("البث الرسمي المباشر: فشل الشبكة لا يوقف البوت، ويبقى عدم تكرار البث محفوظاً في mergeStates وpruneState، واختبارات RSS لا تستدعي خدمة البث", async () => {
  // 1) فشل الشبكة لا يرمي استثناء ولا ينشر شيئاً
  const rFail = await runOfficialLiveCoverage(
    { state: defaultState(), nowMs: NOW, chatId: "@SportNews2300", dryRun: false, persist: () => {} },
    {
      sources: OFFICIAL_LIVE_SOURCES.slice(0, 2),
      fetchImpl: async () => { throw new Error("Network disconnected"); },
      publishFn: async () => { throw new Error("لا يجوز الإرسال عند غياب البث!"); },
    }
  );
  assert.equal(rFail.ok, true);
  assert.equal(rFail.count, 0);

  // 2) mergeStates يحتفظ بالمفتاحين وpruneState يحتفظ بالحديث ويحذف القديم من officialLiveChecks و30 يوماً من officialLive
  const a = defaultState();
  a.officialLive["yt:Live1111111"] = NOW - 10 * 60 * 1000;
  a.officialLive["yt:Old11111111"] = NOW - 31 * 24 * 3600 * 1000;
  a.officialLiveChecks["yt:Chk11111111"] = NOW - 1000;
  const b = defaultState();
  b.officialLive["yt:Live1111111"] = NOW - 5 * 60 * 1000;
  const merged = mergeStates(a, b);
  assert.ok(merged.officialLive["yt:Live1111111"] >= NOW - 5 * 60 * 1000, "mergeStates يدمج officialLive بأحدث وقت");
  pruneState(merged, NOW);
  assert.ok(merged.officialLive["yt:Live1111111"], "البث الحديث باقٍ في ذاكرة عدم التكرار");
  assert.ok(!merged.officialLive["yt:Old11111111"], "ما تجاوز 30 يوماً يُنقّى نظيفاً");

  // 3) تمرير rssItems كمصفوفة في runAutopost بلا enableOfficialLive لا يُشغّل أي طلب لصفحات يوتيوب نهائياً
  let ytCalls = 0;
  const rr = await runAutopost({
    mode: "news", maxNews: 1, rssItems: [], nowMs: NOW, stateFile: path.join(os.tmpdir(), "rss-only-ol-" + Date.now() + ".json"),
    enableMatches: false, skipVideos: true,
    officialLiveFetch: async () => { ytCalls++; throw new Error("should not be called"); },
  });
  assert.equal(ytCalls, 0, "عند وجود rssItems مصفوفة وبدون تفعيل الخدمة صفر استدعاءات ليوتيوب!");
});


/* ───────────────────── اختبارات حزمة نمو القناة العضوي (بلا أي شبكة حقيقية) ───────────────────── */

await test("نمو: استطلاعات الرابطة الجزائرية تُبنى من مواعيد حقيقية موثقة في جداول مقالات الموقع بلا اختلاق وقالبها نظيف", () => {
  const fixtures = loadVerifiedLocalFixtures(path.resolve("content/articles"));
  assert.ok(fixtures.length >= 6, `جدول المقالات الموثق يعطي مباريات الرابطة القادمة الفعلية (الفعلي=${fixtures.length})`);

  const findM = (h, a) => fixtures.find((f) => f.home.ar.includes(h) && f.away.ar.includes(a));
  const crbJsk = findM("شباب بلوزداد", "شبيبة القبائل");
  assert.ok(crbJsk, "قمة بلوزداد × شبيبة القبائل موجودة");
  assert.equal(crbJsk.kickoffMs, Date.parse("2026-12-22T20:00:00+01:00"), "موعدها الحقيقي الثلاثاء 22 ديسمبر 20:00 بتوقيت الجزائر");

  const derby = findM("اتحاد الجزائر", "مولودية الجزائر");
  assert.ok(derby && derby.derby, "ديربي العاصمة اتحاد الجزائر × مولودية الجزائر موجود مع وسم ديربي");
  assert.equal(derby.kickoffMs, Date.parse("2026-12-25T18:00:00+01:00"), "موعد الديربي الحقيقي الجمعة 25 ديسمبر 18:00 بتوقيت الجزائر");

  const mcaJss = findM("مولودية الجزائر", "شبيبة الساورة");
  assert.ok(mcaJss && mcaJss.kickoffMs === Date.parse("2026-12-29T20:00:00+01:00"), "مولودية الجزائر × شبيبة الساورة يوم 29 ديسمبر الساعة 20:00");

  const crbQsm = findM("شباب بلوزداد", "شباب قسنطينة");
  assert.ok(crbQsm && crbQsm.away.ar === "شباب قسنطينة", "الاسم الطويل للقسنطيني يُختصر نظيفاً لشباب قسنطينة ولا يبقى فيه وصف زائد");

  assert.equal(new Set(fixtures.map((f) => f.key)).size, fixtures.length, "مفاتيح المباريات فريدة");
  for (const f of fixtures) {
    assert.ok(f.home.ar && f.away.ar && !/[A-Za-z]/.test(`${f.home.ar}${f.away.ar}`), "أسماء الفريقين عربية بالكامل");
    const poll = composeMatchPoll(f);
    assert.ok(poll.question.length >= 40 && poll.question.length <= 300, "السؤال ضمن حد تيليجرام 300 حرف");
    assert.ok(poll.question.includes(f.home.ar) && poll.question.includes(f.away.ar), "السؤال يذكر الفريقين الفعليين");
    assert.ok(poll.question.includes("بتوقيت الجزائر") && !poll.question.includes("http") && !/<[a-z]/i.test(poll.question));
    assert.equal(poll.options.length, 3, "ثلاثة خيارات: فريق 1، تعادل، فريق 2");
    assert.ok(poll.options.some((o) => o.text === f.home.ar) && poll.options.some((o) => o.text === f.away.ar) && poll.options.some((o) => o.text.includes("تعادل")));
    for (const o of poll.options) assert.ok(typeof o.text === "string" && o.text.length >= 1 && o.text.length <= 100);
  }

  const shareUrl = buildChannelShareUrl();
  assert.ok(shareUrl.startsWith("https://t.me/share/url?url="), "زر المشاركة داخلي لتيليجرام عبر t.me/share/url");
  assert.ok(shareUrl.length <= 256, `رابط زر المشاركة لا يتجاوز 256 حرفاً (الفعلي=${shareUrl.length})`);
  const decoded = decodeURIComponent(shareUrl);
  assert.ok(decoded.includes("https://t.me/SportNews2300") && !decoded.includes("facebook.com") && !decoded.includes("youtube.com"), "الرابط المشارَك هو رابط القناة على تيليجرام فقط");
});

await test("نمو: استطلاعات sendPoll الحقيقية عبر runAutopost — 1 كحد أقصى كل 20 ساعة، بلا تكرار للمباراة، لا استطلاع متأخر ولا ليلي، وتُغلق عند الانطلاق", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "growth-polls-"));
  const stateFile = path.join(dir, "state.json");
  const realFixtures = loadVerifiedLocalFixtures(path.resolve("content/articles"));
  const tgPolls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    assert.ok(u.includes("api.telegram.org"), `ممنوع أي طلب شبكة خارج تيليجرام الوهمي هنا: ${u}`);
    const method = u.split("/").pop();
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (method === "sendPoll") tgPolls.push(body);
    return mockResp(200, { ok: true, result: { message_id: 3000 + tgPolls.length } });
  };
  try {
    const newsItem = {
      title: "مبابي يقود ريال مدريد لفوز مهم في الليغا الإسبانية",
      summary: "قدم ريال مدريد أداءً هجومياً قوياً في الدوري الإسباني بقيادة مبابي.",
      link: "https://www.kooora.com/growth-news-1",
      canonicalLink: "https://www.kooora.com/growth-news-1",
      timestamp: NOW - 30 * 60 * 1000,
      imageUrl: "",
      categories: [],
    };
    // NOW = الثلاثاء 22 ديسمبر 2026 الساعة 10:00 بتوقيت الجزائر (ضمن ساعات النشاط 09:00–23:00)
    const common = {
      mode: "news", maxNews: 1, rssItems: [newsItem], fetchBodies: false,
      includeStatements: false, skipMatchCoverage: true, skipVideos: true,
      enableGrowth: true, stateFile,
      growthOptions: { skipWelcome: true, localFixtures: realFixtures, espnMatches: [] },
    };

    // الجولة 1: تختار قمة بلوزداد × شبيبة القبائل الليلة (الأقرب انطلاقاً من قوائم الرابطة الموثقة) — ولا تُحسب في newsCount
    const r1 = await runAutopost({ ...common, nowMs: NOW });
    assert.equal(r1.ok, true);
    assert.equal(r1.growthPollCount, 1, "أُرسل استطلاع واحد في الجولة الأولى");
    assert.equal(r1.growthWelcomeCount, 0);
    assert.equal(r1.newsCount, 1, "الاستطلاع لا يُضاف إلى newsCount");
    assert.equal(tgPolls.length, 1, "استدعاء sendPoll فعلي واحد وصل لتيليجرام");
    const p1 = tgPolls[0];
    assert.equal(p1.type, "regular", "استطلاع عادي وليس quiz");
    assert.equal(p1.is_anonymous, true);
    assert.equal(p1.allows_multiple_answers, false);
    assert.equal(p1.close_date, Math.floor(Date.parse("2026-12-22T20:00:00+01:00") / 1000), "الاستطلاع يُغلق تلقائياً عند صافرة انطلاق المباراة");
    assert.ok(p1.options.some((o) => o.text.includes("شباب بلوزداد")) && p1.options.some((o) => o.text.includes("شبيبة القبائل")), "خيارات الاستطلاع هي الفريقان الحقيقيان");
    assert.ok(!p1.reply_markup, "لا روابط في رسالة الاستطلاع");
    assert.equal(Object.keys(JSON.parse(fs.readFileSync(stateFile, "utf8")).growthPolls).length, 1);

    // الجولة 2 بعد ساعة: فاصل الـ20 ساعة لم يمضِ فلا استطلاع جديد
    const r2 = await runAutopost({ ...common, nowMs: NOW + 60 * 60 * 1000 });
    assert.equal(r2.growthPollCount, 0, "فاصل 20 ساعة يمنع استطلاعاً ثانياً في نفس اليوم");
    assert.equal(tgPolls.length, 1, "صفر استطلاعات إضافية خلال الفاصل");

    // نافذة قرب الانطلاق (30 دقيقة فقط قبل البداية) وخبر ليلي (02:00 صباحاً بتوقيت الجزائر): لا استطلاع
    const nearKick = [{ key: "near1", state: "pre", kickoffMs: NOW + 30 * 60 * 1000, leagueShortAr: "الرابطة الأولى", home: { ar: "وفاق سطيف", raw: "وفاق سطيف" }, away: { ar: "مولودية وهران", raw: "مولودية وهران" } }];
    let directApiCalls = 0;
    const countingApi = async () => { directApiCalls++; return { ok: true, data: { message_id: 99 } }; };
    const rNear = await runGrowthCoverage(
      { state: defaultState(), nowMs: NOW, chatId: "@SportNews2300", dryRun: false, persist: () => {} },
      { skipWelcome: true, localFixtures: nearKick, espnMatches: [], apiFn: countingApi }
    );
    assert.equal(rNear.pollCount, 0, "مباراة تنطلق بعد 30 دقيقة فقط لا تُستطلع");

    const rNight = await runGrowthCoverage(
      { state: defaultState(), nowMs: Date.parse("2026-12-22T02:00:00+01:00"), chatId: "@SportNews2300", dryRun: false, persist: () => {} },
      { skipWelcome: true, localFixtures: realFixtures, espnMatches: [], apiFn: countingApi }
    );
    assert.equal(rNight.pollCount, 0, "لا استطلاعات في ساعات الليل الهادئة (02:00 فجراً)");
    assert.equal(directApiCalls, 0);

    // لا تكرار لنفس المباراة أبداً حتى لو تغيرت ساعة أو مضى الفاصل ومازالت المباراة pre، وبعدها تنتقل لمباراة أخرى
    const singleFix = [{ key: "fix-A", kickoffMs: NOW + 10 * 3600 * 1000, leagueShortAr: "الرابطة الأولى (موبيليس)", home: { ar: "شبيبة القبائل", raw: "شبيبة القبائل" }, away: { ar: "شباب بلوزداد", raw: "شباب بلوزداد" } }];
    const stNoRep = defaultState();
    const goRep = { skipWelcome: true, localFixtures: singleFix, espnMatches: [], pollCooldownMs: 2 * 3600 * 1000, apiFn: countingApi };
    const s1 = await runGrowthCoverage({ state: stNoRep, nowMs: NOW, chatId: "@SportNews2300", dryRun: false }, goRep);
    assert.equal(s1.pollCount, 1);
    const beforeSecond = directApiCalls;
    const s2 = await runGrowthCoverage({ state: stNoRep, nowMs: NOW + 3 * 3600 * 1000, chatId: "@SportNews2300", dryRun: false }, goRep);
    assert.equal(s2.pollCount, 0, "المباراة التي استُطلعت لا تُستطلع مرتين نهائياً");
    assert.equal(directApiCalls, beforeSecond);

    // فلتر أهمية مباريات ESPN: القمم والفرق الجزائرية فقط، وأسماء أنديتنا مترجمة صحيحاً (MC Alger → مولودية الجزائر)
    const scMC = scoreEspnPollMatch({ slug: "caf.champions", state: "pre", home: { raw: "MC Alger", ar: "مولودية الجزائر" }, away: { raw: "Zamalek", ar: "الزمالك" } });
    assert.ok(scMC.score >= 900 && scMC.homeAr === "مولودية الجزائر", "مباريات أنديتنا القارية لها أولوية قصوى واسمها عربي سليم");
    const scBoring = scoreEspnPollMatch({ slug: "esp.1", state: "pre", home: { raw: "Getafe", ar: "خيتافي" }, away: { raw: "Alaves", ar: "ألافيس" } });
    assert.equal(scBoring.score, 0, "المباريات العادية غير الكبيرة لا تولّد استطلاعاً مزعجاً");

    const worldPolls = [];
    const rWorld = await runGrowthCoverage(
      { state: defaultState(), nowMs: NOW, chatId: "@SportNews2300", dryRun: false },
      {
        skipWelcome: true,
        localFixtures: [],
        apiFn: async (method, payload) => { if (method === "sendPoll") worldPolls.push(payload); return { ok: true, data: { message_id: 55 } }; },
        espnMatches: [
          { id: "E1", slug: "esp.1", leagueShortAr: "الدوري الإسباني", state: "pre", kickoffMs: NOW + 8 * 3600 * 1000, home: { raw: "Real Madrid", ar: "ريال مدريد" }, away: { raw: "Barcelona", ar: "برشلونة" } },
          { id: "E2", slug: "esp.1", leagueShortAr: "الدوري الإسباني", state: "in", kickoffMs: NOW - 3600 * 1000, home: { raw: "Real Madrid", ar: "ريال مدريد" }, away: { raw: "Sevilla", ar: "إشبيلية" } },
          { id: "E3", slug: "esp.1", leagueShortAr: "الدوري الإسباني", state: "pre", kickoffMs: NOW + 8 * 3600 * 1000, home: { raw: "Getafe", ar: "خيتافي" }, away: { raw: "Alaves", ar: "ألافيس" } },
        ],
      }
    );
    assert.equal(rWorld.pollCount, 1);
    assert.equal(worldPolls.length, 1);
    assert.ok(worldPolls[0].options.some((o) => o.text === "ريال مدريد") && worldPolls[0].options.some((o) => o.text === "برشلونة"), "قمة ريال مدريد وبرشلونة تُنتقى وتُعرض أسماء أنديتها بالعربية");

    // dryRun: تُرجع معاينة الاستطلاع والترحيب ولا ترسل لتيليجرام ولا تعدّل ملف الذاكرة
    const tgBefore = tgPolls.length;
    const beforeFile = fs.readFileSync(stateFile, "utf8");
    const rDry = await runAutopost({
      ...common, nowMs: NOW + 2 * 3600 * 1000, dryRun: true,
      growthOptions: { skipWelcome: false, localFixtures: realFixtures, espnMatches: [] },
    });
    assert.equal(tgPolls.length, tgBefore, "dryRun لا يستدعي sendPoll نهائياً");
    assert.equal(fs.readFileSync(stateFile, "utf8"), beforeFile, "dryRun لا يكتب ملف الذاكرة");
    assert.equal(rDry.growthWelcomeCount, 1, "dryRun يُظهر معاينة رسالة الترحيب");
    assert.equal(rDry.newsCount, 0, "الأخبار الممرّرة في الجولة الأولى سبق نشرها فلا تكرار في dryRun لها");
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await test("نمو: رسالة ترحيب مثبتة واحدة فقط بزر «شارك القناة مع أصدقائك» — فشل صلاحية التثبيت لا يوقف البوت ولا يعيد الإرسال، وdryRun آمن", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "growth-welcome-"));
  const stFile = path.join(dir, "state.json");
  const origFetch = globalThis.fetch;
  const sent = [];
  let pinShouldFail = true;

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    assert.ok(u.includes("api.telegram.org"), `ممنوع طلب شبكة خارجي في اختبار الترحيب: ${u}`);
    const method = u.split("/").pop();
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    sent.push({ method, body });
    if (method === "sendMessage") {
      return mockResp(200, { ok: true, result: { message_id: 7777 } });
    }
    if (method === "pinChatMessage") {
      if (pinShouldFail) return mockResp(400, { ok: false, description: "Bad Request: not enough rights to pin messages" });
      return mockResp(200, { ok: true, result: true });
    }
    return mockResp(200, { ok: true, result: true });
  };

  try {
    const worldItem = {
      title: "ليفربول يستعد لمواجهة تشيلسي في البريميرليغ", summary: "قمة مرتقبة في الدوري الإنجليزي الممتاز.",
      link: "https://www.kooora.com/welcome-world", canonicalLink: "https://www.kooora.com/welcome-world",
      timestamp: NOW - 100000, categories: [], imageUrl: "",
    };
    const baseOpts = {
      mode: "news", maxNews: 1, rssItems: [worldItem], fetchBodies: false, includeStatements: false,
      skipMatchCoverage: true, skipVideos: true, enableGrowth: true, stateFile: stFile,
      growthOptions: { localFixtures: [], espnMatches: [] },
    };

    // الجولة الأولى: تُرسل الرسالة الترحيبية بزر المشاركة، يفشل التثبيت لغياب الصلاحية، لكن الرسالة محفوظة كمُرسلة ولن تتكرر
    const r1 = await runAutopost({ ...baseOpts, nowMs: NOW });
    assert.equal(r1.ok, true, "فشل تثبيت الترحيب بسبب الصلاحية لا يوقف الجولة");
    assert.equal(r1.growthWelcomeCount, 1);
    assert.equal(r1.newsCount, 1);
    const welcomeMsgs = sent.filter((c) => c.method === "sendMessage" && c.body.parse_mode === "HTML" && c.body.reply_markup);
    assert.equal(welcomeMsgs.length, 1, "رسالة ترحيبية واحدة مرسلة مع أزرار");
    const wb = welcomeMsgs[0].body;
    assert.equal(wb.chat_id, DEFAULT_CHAT_ID);
    assert.equal(wb.link_preview_options?.is_disabled, true, "معاينة الروابط معطلة في رسالة الترحيب");
    assert.ok(stripHtmlToPlain(wb.text).includes("الرابطة الأولى") && stripHtmlToPlain(wb.text).includes("الخضر"));
    const rows = wb.reply_markup.inline_keyboard;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].length, 1, "زر واحد واضح فقط بلا تشويش");
    const btn = rows[0][0];
    assert.ok(btn.text.includes("شارك القناة مع أصدقائك"));
    assert.ok(btn.url.startsWith("https://t.me/share/url?url=") && btn.url.length <= 256);
    assert.ok(decodeURIComponent(btn.url).includes("https://t.me/SportNews2300"));

    const pinCalls = sent.filter((c) => c.method === "pinChatMessage");
    assert.equal(pinCalls.length, 1, "حُاول التثبيت مرة واحدة");
    assert.equal(pinCalls[0].body.message_id, 7777);
    assert.equal(pinCalls[0].body.disable_notification, true, "التثبيت صامت بلا إشعار مزعج للمتابعين");

    const st1 = JSON.parse(fs.readFileSync(stFile, "utf8"));
    assert.equal(st1.growthWelcomeSentAt, NOW, "وقت إرسال الترحيب محفوظ رغم فشل التثبيت");

    // جولة ثانية وجديدة من نفس stateFile: لا ترحيب جديد ولا محاولة تثبيت جديدة
    const r2 = await runAutopost({ ...baseOpts, nowMs: NOW + 15 * 60 * 1000, rssItems: [] });
    assert.equal(r2.growthWelcomeCount, 0, "الرسالة الترحيبية لا تُرسل مرتين أبداً");
    assert.equal(sent.filter((c) => c.method === "pinChatMessage").length, 1, "لا يُعاد طلب التثبيت بعد نجاح إرسال الرسالة");

    // dryRun عبر runGrowthCoverage مع pinShouldFail=false: صفر استدعاءات لتيليجرام وصفر تعديل لـstate
    const drySt = defaultState();
    const snap = JSON.stringify(drySt);
    const beforeSent = sent.length;
    const rDryG = await runGrowthCoverage(
      { state: drySt, nowMs: NOW, chatId: "@SportNews2300", dryRun: true, persist: () => { throw new Error("persist ممنوع في dryRun"); } },
      { localFixtures: [], espnMatches: [], apiFn: async () => { throw new Error("لا اتصال في dryRun"); } }
    );
    assert.equal(rDryG.welcomeCount, 1);
    assert.equal(rDryG.items.length, 1);
    assert.equal(sent.length, beforeSent);
    assert.equal(JSON.stringify(drySt), snap, "state لم يتغير في dryRun");

    // حالة نجاح التثبيت في قناة جديدة (stateFile آخر): pinned = true
    pinShouldFail = false;
    const stFile2 = path.join(dir, "state2.json");
    const rPinOk = await runAutopost({ ...baseOpts, stateFile: stFile2, rssItems: [], nowMs: NOW });
    assert.equal(rPinOk.growthWelcomeCount, 1);
    assert.ok(rPinOk.items.some((i) => i.type === "growth-welcome" && i.pinned === true), "التثبيت نجح عندما تتوفر الصلاحية");

    // الدمج والتخزين والتقليم: growthWelcomeSentAt وgrowthPolls لا يضيعان عبر mergeStates/pruneState
    const DAY = 24 * 3600 * 1000;
    const a = mergeStates(
      { growthWelcomeSentAt: NOW - DAY, growthPolls: { m1: NOW - DAY, oldPoll: NOW - 40 * DAY } },
      { growthWelcomeSentAt: 0, growthPolls: { m1: NOW - DAY / 2, m2: NOW - 3600000 } }
    );
    assert.equal(a.growthWelcomeSentAt, NOW - DAY, "mergeStates يحتفظ بأقدم/أول وقت ترحيب فعلي (>0) ولا يُلغيه الصفر");
    assert.equal(a.growthPolls.m1, NOW - DAY / 2);
    assert.equal(a.growthPolls.m2, NOW - 3600000);
    pruneState(a, NOW);
    assert.ok(!a.growthPolls.oldPoll, "pruneState يحذف مفاتيح استطلاعات أقدم من 30 يوماً");
    assert.equal(a.growthPolls.m2, NOW - 3600000);
    assert.equal(a.growthWelcomeSentAt, NOW - DAY, "pruneState لا يحذف وقت الترحيب المثبّت");
    pruneState(a, NOW + 200 * DAY);
    assert.equal(a.growthWelcomeSentAt, NOW - DAY, "وقت الترحيب دائم ولا يُقلَّم حتى بعد شهور");
    assert.ok(WELCOME_MESSAGE_TEXT.includes("الرابطة") && WELCOME_MESSAGE_TEXT.length < 1000, "نص الترحيب قصير ومريح ومخصص لمحتوى القناة");
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await test("نمو: الأخبار الجزائرية («الخضر»، «مولودية»، «اتحاد العاصمة»، «جمعية الشلف») تُصنّف محلية وتحصل على نبضة في دفعة النشر مع حفظ الكرة العالمية", async () => {
  const localCases = [
    ["الخضر يدخلون معسكراً تدريبياً استعداداً للموعد القاري", "algeria-stars"],
    ["اتحاد العاصمة يحسم صفقة مهاجم جديد قبل ديربي الجزائر", "algeria-league"],
    ["مولودية تعلن قائمة اللاعبين لمواجهة الجولة القادمة", "algeria-league"],
    ["جمعية الشلف يقترب من التعاقد مع مدرب جديد", "algeria-league"],
    ["اتحاد الحراش يعود بفوز ثمين من ملعب مضيفه", "algeria-league"],
    ["شباب الساورة يفاجئ المتصدر بثلاثية", "algeria-league"],
  ];
  for (const [t, expectedBucket] of localCases) {
    const c = classifyFootballItem({ title: t, summary: "مستجدات الكرة الجزائرية خلال اليوم.", categories: [] });
    assert.equal(c.ok, true, `يُقبل خبر الكرة الجزائرية: ${t}`);
    assert.equal(c.scope, "algeria", `يُصنّف محلياً وليس عالمياً: ${t}`);
    assert.equal(c.bucket, expectedBucket, `الباقة الصحيحة لـ: ${t}`);
  }

  // لا اختلاط بفرق الاتحاد والشباب السعودية ولا بمنتخب المغرب ولا «الخضراء»، ولا اختراق لحظر «مخطط أمني» والوفيات
  const saudi = classifyFootballItem({ title: "8 أهداف في تعادل مثير بين الاتحاد والشباب بدوري «روشن»", summary: "دوري روشن السعودي.", categories: [] });
  assert.equal(saudi.scope, "world", "الاتحاد والشباب بدوري روشن كرة سعودية وليست جزائرية");
  const morocco = classifyFootballItem({ title: "المنتخب المغربي يستعد لمباراة قوية في كرة القدم", summary: "أسود الأطلس في تربص.", categories: [] });
  assert.notEqual(morocco.bucket, "algeria-stars", "المنتخب المغربي لا يُصنّف منتخباً جزائرياً");
  const greenWord = classifyFootballItem({ title: "ملاعب الخضراء تستضيف قمة كرة القدم في إنجلترا", summary: "الدوري الإنجليزي.", categories: [] });
  assert.equal(greenWord.scope, "world", "كلمة «الخضراء» لا تطابق لقب «الخضر» بفضل حدود الكلمة");

  const blockedRaw = [
    {
      title: "مخطط أمني مشدد لديربي مولودية الجزائر واتحاد الجزائر",
      summary: "خبر أمني.", link: "https://www.ennaharonline.com/sec-growth-x", canonicalLink: "https://www.ennaharonline.com/sec-growth-x",
      feedUrl: "https://www.ennaharonline.com/feed/", timestamp: NOW - 30 * 60000, categories: [],
    },
  ];
  assert.equal(getEligibleNews(blockedRaw, defaultState(), NOW).length, 0, "«مخطط أمني» لا يمرّ حتى لو ذكر أنديتنا");

  // دفعة أخبار (maxNews=3) فيها 6 أخبار عالمية عالية الأولوية وخبر جزائري واحد — يُضمن ظهور الخبر الجزائري في المنشور فعلياً
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boost-alg-"));
  const stFile = path.join(dir, "state.json");
  const rssItems = [
    { title: "ريال مدريد يفوز على برشلونة بثلاثية في الدوري الإسباني", summary: "قمة الليغا انتهت لصالح ريال مدريد على ملعب سانتياغو برنابيو.", link: "https://www.kooora.com/g1", canonicalLink: "https://www.kooora.com/g1", timestamp: NOW - 10 * 60000, categories: [] },
    { title: "هالاند يتألق ويقود مانشستر سيتي لفوز كبير على تشيلسي", summary: "ثلاثة أهداف متتالية لمانشستر سيتي في البريميرليغ.", link: "https://www.skynewsarabia.com/g2", canonicalLink: "https://www.skynewsarabia.com/g2", timestamp: NOW - 12 * 60000, categories: [] },
    { title: "بايرن ميونخ يدخل الميركاتو لضم مهاجم بوروسيا دورتموند", summary: "مفاوضات ساخنة بين الناديين الألمانيين في سوق الانتقالات.", link: "https://arabic.rt.com/g3", canonicalLink: "https://arabic.rt.com/g3", timestamp: NOW - 15 * 60000, categories: [] },
    { title: "ليفربول يعلن تشكيلته لمواجهة أرسنال في قمة الأسبوع", summary: "قرارات فنية مهمة في تشكيلة ليفربول قبل اللقاء المرتقب.", link: "https://www.kooora.com/g4", canonicalLink: "https://www.kooora.com/g4", timestamp: NOW - 20 * 60000, categories: [] },
    { title: "يوفنتوس يقترب من التعاقد مع نجم نابولي في صفقة مدوية", summary: "اتفاق شفهي في انتظار التوقيع الرسمي بين الناديين الإيطاليين.", link: "https://www.skynewsarabia.com/g5", canonicalLink: "https://www.skynewsarabia.com/g5", timestamp: NOW - 25 * 60000, categories: [] },
    { title: "باريس سان جيرمان يفوز على مارسيليا في الكلاسيكو الفرنسي", summary: "الفريق الباريسي يحسم الكلاسيكو لصالحه في الدوري الفرنسي.", link: "https://www.kooora.com/g6", canonicalLink: "https://www.kooora.com/g6", timestamp: NOW - 28 * 60000, categories: [] },
    {
      title: "مولودية الجزائر تستأنف تدريباتها بقوة قبل ديربي العاصمة المرتقب",
      summary: "دخلت مولودية الجزائر في حصة تدريبية تحضيرية للديربي أمام اتحاد الجزائر في الرابطة الأولى.",
      link: "https://www.echoroukonline.com/football-mca-prep", canonicalLink: "https://www.echoroukonline.com/football-mca-prep",
      feedUrl: "https://www.echoroukonline.com/feed/",
      timestamp: NOW - 8 * 60000, imageUrl: "", categories: [],
    },
  ];

  const origFetch = globalThis.fetch;
  const sentTexts = [];
  const tgMethods = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    assert.ok(u.includes("api.telegram.org"), `لا أي طلب شبكي غير تيليجرام الوهمي: ${u}`);
    const method = u.split("/").pop();
    tgMethods.push(method);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (body.text) sentTexts.push(String(body.text));
    if (body.caption) sentTexts.push(String(body.caption));
    return mockResp(200, { ok: true, result: { message_id: sentTexts.length } });
  };
  try {
    const r1 = await runAutopost({
      mode: "news", maxNews: 3, rssItems, fetchBodies: false, includeStatements: false,
      skipMatchCoverage: true, skipVideos: true, newsGapMs: 0, stateFile: stFile, nowMs: NOW,
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.newsCount, 3, "السقف الإجمالي maxNews=3 محترم بلا زيادة");
    assert.ok(r1.newsItems.some((i) => i.bucket === "algeria-league" && i.title.includes("مولودية الجزائر")), "الخبر الجزائري الطازج ظهر فعلياً في المنشور ولم يُبتلع بالأخبار العالمية فقط");
    assert.ok(r1.newsItems.some((i) => i.bucket && i.bucket.startsWith("world")), "الكرة العالمية حاضرة أيضاً في نفس الدفعة (توازن لا طغيان)");
    assert.ok(sentTexts.every((t) => !t.includes("echoroukonline.com") && !t.includes("kooora.com") && !t.includes("اقرأ التفاصيل")), "لا روابط مصادر في منشورات الأخبار");
    assert.ok(!tgMethods.includes("sendPoll"), "وجود rssItems مصفوفة بدون enableGrowth لا يُشغّل الاستطلاعات تلقائياً");
    assert.equal(r1.growthPollCount, 0);

    const r2 = await runAutopost({
      mode: "news", maxNews: 3, rssItems, fetchBodies: false, includeStatements: false,
      skipMatchCoverage: true, skipVideos: true, newsGapMs: 0, stateFile: stFile, nowMs: NOW + 10 * 60000,
    });
    assert.ok(!r2.newsItems.some((i) => i.title.includes("مولودية الجزائر تستأنف تدريباتها")), "الخبر الجزائري المنشور لا يتكرر في الجولة التالية");
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await test("نمو: خدمة النمو لا تُشغّل نفسها في اختبارات rssItems بلا تفعيل صريح، وفشل الشبكة أو رفض sendPoll لا يوقف الأخبار ولا يحفظ ذاكرة وهمية", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "growth-safe-"));
  const stFile = path.join(dir, "state.json");
  const worldItem = {
    title: "أرسنال يفوز على نيوكاسل في قمة البريميرليغ", summary: "المدفعجية حققوا فوزاً ثميناً على نيوكاسل في الدوري الإنجليزي.",
    link: "https://www.kooora.com/safe-1", canonicalLink: "https://www.kooora.com/safe-1", timestamp: NOW - 15 * 60000, categories: [], imageUrl: "",
  };

  let apiCallsWhenDisabled = 0;
  const origFetchOff = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (!String(url).includes("api.telegram.org")) throw new Error("unexpected non-telegram url in offline test: " + url);
    return mockResp(200, { ok: true, result: { message_id: 77 } });
  };
  let rOff;
  try {
    rOff = await runAutopost({
      mode: "news", maxNews: 1, rssItems: [worldItem], fetchBodies: false, includeStatements: false,
      skipMatchCoverage: true, skipVideos: true, stateFile: stFile, nowMs: NOW,
      growthOptions: { apiFn: async () => { apiCallsWhenDisabled++; return { ok: true, data: { message_id: 1 } }; } },
    });
  } finally {
    globalThis.fetch = origFetchOff;
  }
  assert.equal(rOff.ok, true);
  assert.equal(rOff.newsCount, 1, "الأخبار تُنشر بشكل طبيعي بدون خدمة النمو");
  assert.equal(rOff.growthWelcomeCount, 0);
  assert.equal(rOff.growthPollCount, 0);
  assert.equal(apiCallsWhenDisabled, 0, "صفر استدعاءات لخدمة النمو عند غياب enableGrowth وتمرير rssItems");

  // عند تفعيلها صراحة في بيئة شبكية فاشلة: الخدمة تبتلع فشل الشبكة بهدوء، وتنشر الأخبار، ولا تحفظ ذاكرة إرسال لم يحدث
  const stFile2 = path.join(dir, "state2.json");
  let attemptedApi = 0;
  const origFetchSafe = globalThis.fetch;
  let newsSentCount = 0;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    assert.ok(u.includes("api.telegram.org"), `لا شبكة خارجية في اختبار صمود خدمة النمو: ${u}`);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (body.text || body.caption) newsSentCount++;
    return mockResp(200, { ok: true, result: { message_id: 123 } });
  };
  let rFail;
  try {
  rFail = await runAutopost({
    mode: "news", maxNews: 1, rssItems: [worldItem, { ...worldItem, title: "تشيلسي يتعادل مع أستون فيلا في الدوري الإنجليزي", link: "https://www.kooora.com/safe-2", canonicalLink: "https://www.kooora.com/safe-2" }],
    fetchBodies: false, includeStatements: false, skipMatchCoverage: true, skipVideos: true,
    enableGrowth: true, stateFile: stFile2, nowMs: NOW,
    growthOptions: {
      apiFn: async (method) => {
        attemptedApi++;
        if (method === "sendMessage") throw new Error("simulated network timeout");
        if (method === "sendPoll") return { ok: false, description: "Bad Request: simulated rejection" };
        return { ok: true };
      },
      localFixtures: [{ key: "fail-poll-1", kickoffMs: NOW + 3 * 3600 * 1000, leagueShortAr: "الرابطة الأولى", home: { ar: "مولودية الجزائر" }, away: { ar: "اتحاد الجزائر" } }],
      espnMatches: [],
      ignoreQuietHours: true,
    },
  });
  } finally {
    globalThis.fetch = origFetchSafe;
  }
  assert.equal(rFail.ok, true, "فشل شبكة خدمة النمو لا يُفشل المحرك الرئيسي");
  assert.equal(rFail.newsCount, 1, "نشر الأخبار استمر رغم فشل خدمة النمو");
  assert.ok(newsSentCount >= 1, "رسالة الخبر وصلت عبر fetch لتيليجرام الوهمي رغم رمي apiFn خطأً");
  assert.equal(rFail.growthWelcomeCount, 0, "الترحيب الذي فشل إرساله لم يُحسب كمُرسل");
  assert.equal(rFail.growthPollCount, 0, "الاستطلاع الذي رفضه تيليجرام لم يُحسب كمُرسل");
  assert.ok(attemptedApi >= 2, "حاولت الخدمة فعلاً وأمسكت الخطأ داخلياً");
  const stAfterFail = JSON.parse(fs.readFileSync(stFile2, "utf8"));
  assert.equal(stAfterFail.growthWelcomeSentAt, 0, "لا يُحفظ growthWelcomeSentAt إلا بعد نجاح sendMessage");
  assert.deepEqual(stAfterFail.growthPolls, {}, "لا يُحفظ مفتاح استطلاع في growthPolls إلا بعد نجاح sendPoll");

  fs.rmSync(dir, { recursive: true, force: true });
});

/* ───────────── اختبارات نظام الربح الحقيقي من الإعلانات والرعايات المدفوعة (لا مراهنات ولا إعلانات وهمية ولا نشر بلا موافقة) ───────────── */

import {
  DEFAULT_ADS_FILE,
  DEFAULT_AD_GAP_MS,
  AD_MEMORY_MS,
  loadSponsoredAds,
  validateAdShape,
  validateSponsoredAd,
  composeSponsoredAdPost,
  parseAlgiersTimeInput,
  computeAdRateCard,
  addSponsoredAdDraft,
  setSponsoredAdApproved,
  removeSponsoredAdDraft,
  runSponsoredAds,
} from "./lib/monetization.mjs";

function algiersMs(y, mo, d, h, mi = 0) {
  const pad = (n) => String(n).padStart(2, "0");
  return Date.parse(`${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:00+01:00`);
}

await test("ملف الإعلانات الافتراضي فارغ تماماً []: لا إعلان وهمي، ولا إعلان مدمج، ولا رسالة مراهنات، وأرباح المعلن تبدأ بصفقة حقيقية يضيفها المستخدم", () => {
  assert.ok(DEFAULT_ADS_FILE.endsWith("channel-ads.json"));
  assert.ok(fs.existsSync(DEFAULT_ADS_FILE), "ملف channel-ads.json موجود في المشروع");
  const rawText = fs.readFileSync(DEFAULT_ADS_FILE, "utf8");
  const parsed = JSON.parse(rawText);
  assert.ok(Array.isArray(parsed), "ملف channel-ads.json مصفوفة JSON نقية يمكن تعديلها من الهاتف");
  assert.equal(parsed.length, 0, "لا نضع أي إعلان تجريبي مفعّل أو وهمي في ملف المستخدم الافتراضي");
  assert.equal(loadSponsoredAds().length, 0);
  assert.ok(loadSponsoredAds(path.join(tmpRoot, "missing-ads-file.json")).length === 0, "غياب الملف لا يرمي خطأً ويعيد قائمة فارغة");
});

await test("فلتر الربح النظيف الصارم: يرفض مراهنات وكازينو وIPTV مقرصن ووعود ربح مضمون وروابط غير https، ويشترط approved:true", () => {
  const base = { id: "shop-dz-1", text: "خصم خاص من متجر رياضي على أحذية كرة القدم وقمصان الرابطة بجودة عالية", url: "https://shop-dz.example/offer" };
  const badList = [
    { ...base, id: "bad-1xbet", text: "سجّل في 1xBet مع مكافأة ترحيبية كبيرة على توقعاتك!" },
    { ...base, id: "bad-ar-bet", text: "أفضل موقع مراهنات عربي يعطيك بونص مباشر!" },
    { ...base, id: "bad-casino", text: "اشترك الآن في Casino VIP وأربح ملايين الدولارات" },
    { ...base, id: "bad-iptv", text: "اشتراك iptv مدى الحياة بسعر رخيص جداً" },
    { ...base, id: "bad-guaranteed", text: "انضم لقناتي ووعد بتحقيق ربح مضمون 100% كل أسبوع" },
    { ...base, id: "bad-http", text: base.text, url: "http://insecure-link.com" },
    { ...base, id: "bad-long-url", text: base.text, url: "https://example.com/" + "a".repeat(300) },
    { ...base, id: "bad-empty", text: "إعلان" },
  ];
  for (const item of badList) {
    const res = validateSponsoredAd({ ...item, approved: true });
    assert.equal(res.ok, false, `يجب رفض المحتوى المخالف: ${item.id} (${res.label})`);
  }

  const cleanShapeOnly = validateSponsoredAd(base); // بدون approved:true
  assert.equal(cleanShapeOnly.ok, false, "حتى الإعلان النظيف لا يُنشر طالما approved ليست true صراحةً");
  assert.equal(cleanShapeOnly.reason, "not-approved");
  const valid = validateSponsoredAd({ ...base, approved: true });
  assert.equal(valid.ok, true, "متجر رياضي جزائري مشروع ومعتمد بعد الدفع يُقبل");

  const badDate = parseAlgiersTimeInput("ليس-تاريخاً");
  assert.equal(badDate, null);
  assert.equal(parseAlgiersTimeInput("2026-12-25 20:30"), "2026-12-25T20:30:00+01:00");
  assert.equal(parseAlgiersTimeInput("2026-12-25 25:10"), null, "ساعة غير موجودة تُرفض");
});

await test("قالب «إعلان ممول» شفاف وإلزامي: الوسم أول السطر ولا يمكن إخفاؤه، ونص المعلن مهرّب من HTML، وزر واحد فقط بمسح النص الخطير", () => {
  const post = composeSponsoredAdPost({
    id: "brand-x",
    advertiser: "متجر الخضر <الشلف>",
    text: "تخفيضات بمناسبة ديربي الجزائر على الأطقم الرياضية! (سعر صفقتنا السري لا يظهر أبداً)",
    url: "https://example-dz.com/products",
    buttonText: "تصفح المتجر ⚽",
  });
  assert.ok(post.text.startsWith("📢 <b>إعلان ممول</b>\n"), "الوسم الصريح في أول سطر إلزامي");
  assert.ok(!post.text.includes("<الشلف>"), "وسوم HTML داخل اسم المعلن مُهرّبة لن تُفسد التنسيق");
  assert.ok(post.payload.link_preview_options && post.payload.link_preview_options.is_disabled === true);
  const kb = post.payload.reply_markup.inline_keyboard;
  assert.equal(kb.length, 1, "صف واحد فقط من الأزرار — بلا تكديس ولا تشويش");
  assert.equal(kb[0].length, 1, "زر واحد فقط للمعلن");
  assert.equal(kb[0][0].url, "https://example-dz.com/products");
  assert.equal(kb[0][0].callback_data, undefined);

  const noUrl = composeSponsoredAdPost({ id: "phone-shop", text: "خدمات صيانة شاشات وأجهزة رياضية بأحدث المعدات المعتمدة محلياً في ولايتك اليوم" });
  assert.ok(noUrl.text.startsWith("📢 <b>إعلان ممول</b>"));
  assert.equal(noUrl.payload.reply_markup, undefined, "بدون رابط https صالح لا نضع أي زر مكسور");
});

await test("الجدولة التلقائية المانعة للإزعاج: مسودات approved:false لا تنزل، ولا ليلاً، ولا قبل موعدها، ولا أكثر من إعلان واحد في اليوم الجزائري، وإعلان الغد لا يظهر اليوم", async () => {
  const dayNow = algiersMs(2026, 12, 25, 20, 30); // 20:30 الجزائر
  const draftAd = {
    id: "draft-not-paid",
    approved: false, // مسودة لم يُدفع لها!
    text: "هذا نص تجريبي لمسودة غير معتمدة ولا يجب أن يصل أبداً إلى القناة الجماهيرية",
    publishAt: "2026-12-25T20:00:00+01:00",
  };
  const goodAd1 = {
    id: "real-ad-1",
    approved: true,
    advertiser: "مخبزة رياضية تجريبية",
    text: "عروض نهاية السنة على ملابس التدريب الرياضي الأصلية بأسعار ممتازة وتوصيل متوفر.",
    url: "https://store.example.com/1",
    publishAt: "2026-12-25T20:00:00+01:00", // أمس! لا: اليوم 20:00 قبل 30 دقيقة من 20:30 (في نفس اليوم 25 ديسمبر)
  };
  // تأكد أن موعد اليوم هو 25 ديسمبر وليس 24
  assert.equal(Date.parse(goodAd1.publishAt), algiersMs(2026, 12, 25, 20, 0));

  const goodAd2 = { ...goodAd1, id: "real-ad-2", publishAt: "2026-12-25T20:15:00+01:00" };
  const tomorrowAd = { ...goodAd1, id: "real-ad-tomorrow", publishAt: "2026-12-26T10:00:00+01:00" }; // غداً — لا يجوز نشره اليوم!
  const yesterdayAd = { ...goodAd1, id: "real-ad-yesterday", publishAt: "2026-12-24T20:00:00+01:00" }; // أمس — إعلان فائت لا يظهر متأخراً!

  const apiCalls = [];
  const apiFn = async (method, payload) => {
    apiCalls.push({ method, payload });
    return { ok: true, data: { message_id: 500 + apiCalls.length } };
  };
  let persistCount = 0;
  const st = defaultState();

  // 1) توجد مسودة + إعلان غد فقط في الساعة 20:30 → 0 إرسال!
  const r1 = await runSponsoredAds(
    { state: st, nowMs: dayNow, chatId: "@SportNews2300", persist: () => { persistCount++; } },
    { ads: [draftAd, tomorrowAd], apiFn }
  );
  assert.equal(r1.count, 0);
  assert.equal(apiCalls.length, 0, "لا تُرسل مسودات غير مدفوعة ولا إعلانات الغد قبل موعدها");
  assert.deepEqual(st.publishedAds, {});

  // 2) إعلان أمس متأخر + إعلان اليوم المعتمد + مسودة اليوم → يُرسل إعلان اليوم وحده كرسالة مستقلة
  const r2 = await runSponsoredAds(
    { state: st, nowMs: dayNow, chatId: "@SportNews2300", persist: () => { persistCount++; } },
    { ads: [draftAd, yesterdayAd, tomorrowAd, goodAd1, goodAd2], apiFn }
  );
  assert.equal(r2.count, 1);
  assert.equal(apiCalls.length, 1, "أرسل إعلاناً واحداً فقط في هذه الجولة");
  assert.equal(apiCalls[0].method, "sendMessage");
  assert.equal(apiCalls[0].payload.chat_id, "@SportNews2300");
  assert.ok(apiCalls[0].payload.text.startsWith("📢 <b>إعلان ممول</b>"), "الرسالة المستقلة تحمل وسم الإعلان الصريح");
  assert.equal(st.publishedAds["real-ad-1"], dayNow, "سُجّل المعرّف الصحيح في publishedAds");
  assert.equal(st.publishedAds["draft-not-paid"], undefined, "لم تُسجّل المسودة");
  assert.equal(st.publishedAds["real-ad-yesterday"], undefined, "إعلان أمس الفائت لم يُنشر ولم يُسجّل");
  assert.equal(persistCount, 1);
  assert.ok(!Object.keys(st).some((k) => k === "sentNews" && Object.keys(st.sentNews).length > 0), "الإعلان لا يدخل ذاكرة الأخبار sentNews أبداً");

  // 3) محاولة إرسال إعلان آخر في نفس اليوم الجزائري ليلاً (23:40) أو في اليوم نفسه مهما مرّ → يُرفض بحد «1 يومياً»
  const sameDayLater = await runSponsoredAds(
    { state: st, nowMs: dayNow + 25 * 60 * 1000, chatId: "@SportNews2300", persist: () => {} },
    { ads: [goodAd2], apiFn }
  );
  assert.equal(sameDayLater.count, 0, "إعلان واحد فقط في اليوم حتى لو مرّ وقت قليل");
  assert.equal(apiCalls.length, 1);

  // 4) ساعات الليل (01:00 صباحاً بتوقيت الجزائر) لا نشر فيها إطلاقاً حتى لو كان إعلان معتمد يومه وموعده قد مضى
  const nightMs = algiersMs(2026, 12, 26, 1, 0);
  const nightAd = { ...goodAd1, id: "night-ad", publishAt: "2026-12-26T00:30:00+01:00" };
  const rNight = await runSponsoredAds({ state: st, nowMs: nightMs, persist: () => {} }, { ads: [nightAd], apiFn });
  assert.equal(rNight.count, 0, "لا إعلانات مزعجة الساعة الواحدة صباحاً");
  assert.equal(apiCalls.length, 1);

  // 5) اليوم التالي في النهار (الساعة 12:00) مع إعلان غد الذي صار اليوم، لكن الفاصل من إعلان أمس يجب أن يحترمه (20.5 ساعة > 10 ساعات فبمرّ!)
  const nextDayMs = algiersMs(2026, 12, 26, 12, 0);
  // ثبت الإعلان الأول في يوم غير البارحة لكي لا يمنعه قاعدة «لا إعلان في نفس اليوم الجزائري»:
  st.publishedAds["real-ad-1"] = algiersMs(2026, 12, 24, 21, 0); // أمس الساعة 21:00
  const rDayAfter = await runSponsoredAds({ state: st, nowMs: nextDayMs, persist: () => {} }, { ads: [tomorrowAd], apiFn });
  assert.equal(rDayAfter.count, 1, "في يومه الجديد (اليوم) وبين 9 و23 وبفاصل > 10 ساعات عن أمس ينزل الإعلان");
  assert.equal(st.publishedAds["real-ad-tomorrow"], nextDayMs);
});

await test("أمان dryRun وصمود الفشل الشبكي وذاكرة mergeStates/pruneState/loadState للإعلانات المدفوعة", async () => {
  const tNow = algiersMs(2026, 12, 25, 18, 0);
  const ad = {
    id: "dry-ad",
    approved: true,
    text: "منشور رعاية تجريبي يظهر في المعاينة الآمنة فقط دون أن يُرسل إلى تيليجرام الآن",
    publishAt: "2026-12-25T17:30:00+01:00",
  };
  let called = 0;
  let persisted = 0;
  const apiFn = async () => { called++; return { ok: true, data: { message_id: 77 } }; };
  const stDry = defaultState();
  const snapshot = JSON.stringify(stDry);

  const dryRes = await runSponsoredAds(
    { state: stDry, nowMs: tNow, dryRun: true, persist: () => { persisted++; } },
    { ads: [ad], apiFn }
  );
  assert.equal(dryRes.count, 1);
  assert.equal(dryRes.items[0].messageId, null);
  assert.equal(called, 0, "dryRun لا يستدعي apiFn نهائياً");
  assert.equal(persisted, 0, "dryRun لا يستدعي persist");
  assert.equal(JSON.stringify(stDry), snapshot, "dryRun لا يغيّر state حرفياً");

  // فشل API يُلتقط بهدوء ولا يحفظ المعرّف كأنه نُشر ولا يستدعي persist
  const failApi = async () => { throw new Error("ETIMEDOUT simulated"); };
  const stFail = defaultState();
  const failRes = await runSponsoredAds({ state: stFail, nowMs: tNow, persist: () => { persisted++; } }, { ads: [ad], apiFn: failApi });
  assert.equal(failRes.count, 0);
  assert.deepEqual(stFail.publishedAds, {});
  assert.equal(persisted, 0);

  // دمج الحالة وتقليمها وتحميلها من القرص
  const sa = { ...defaultState(), publishedAds: { "ad-a": tNow, "ad-old": tNow - 10 * 24 * 3600 * 1000 } };
  const sb = { ...defaultState(), publishedAds: { "ad-a": tNow - 5000, "ad-b": tNow - 1000 } };
  const merged = mergeStates(sa, sb);
  assert.equal(merged.publishedAds["ad-a"], tNow, "mergeStates يحتفظ بأحدث طابع لنفس الإعلان");
  assert.equal(merged.publishedAds["ad-b"], tNow - 1000, "mergeStates يجمع مفاتيح الجهتين حتى لا يتكرر الإعلان بين الجولات");

  const oldEntryMs = tNow - AD_MEMORY_MS - 1000;
  merged.publishedAds["ad-too-old"] = oldEntryMs;
  pruneState(merged, tNow);
  assert.equal(merged.publishedAds["ad-too-old"], undefined, "pruneState يمسح فقط سجلات أقدم من سنة كاملة");
  assert.ok(merged.publishedAds["ad-a"] && merged.publishedAds["ad-b"]);

  const stFile = path.join(tmpRoot, "ad-state.json");
  fs.writeFileSync(stFile, JSON.stringify(merged), "utf8");
  const loaded = (await import("./telegram-autopost.mjs")).loadState(stFile);
  assert.equal(loaded.publishedAds["ad-a"], tNow, "loadState يحافظ على publishedAds من ملف الحالة");
});

await test("إدارة المعلنين عبر سكربت سهل + mode=ad في runAutopost ينشر المُعتمد فقط (مستقلاً عن الأخبار ودون كشف سعر الصفقة الداخلي ولا يعيد نشره)", async () => {
  const dir = fs.mkdtempSync(path.join(tmpRoot, "ads-cli-"));
  const adsFile = path.join(dir, "channel-ads.json");

  // يُضاف كمسودة غير معتمدة حتى مع تمرير موعد مستقبلي وقيمة الصفقة!
  const draft = addSponsoredAdDraft(adsFile, {
    id: "Shop-MCA-1",
    advertiser: "متجر الشباب الرياضي",
    text: "عرض خاص لجماهير الكرة في الجزائر: تيشيرتات أصلية وكرة قدم بجودة احترافية مع توصيل سريع.",
    url: "https://mca-shop.example.com",
    buttonText: "اطلب الآن",
    at: "2026-12-25 20:30",
    priceDzd: 2500,
  });
  assert.equal(draft.id, "shop-mca-1", "يُوحّد المعرّف بالأحرف الصغيرة");
  assert.equal(draft.approved, false, "كل إعلان جديد يبدأ كمسودة حتى تستلم ثمنه وتعتمدها");
  assert.equal(draft.publishAt, "2026-12-25T20:30:00+01:00");

  // لا يمكن إضافة إعلان مراهنات حتى بالأمر المباشر!
  assert.throws(() => addSponsoredAdDraft(adsFile, {
    id: "bet-bad",
    text: "مكافأة قمار ومراهنات رياضية مجانية الآن فقط اضغط الرابط",
    url: "https://bet365.example.com",
  }), /مراهنات|مقامرة/i);

  // المسودة لا يمكن تشغيلها حتى في mode=ad اليدوي ما لم تعتمدها!
  const draftResult = await runAutopost({
    mode: "ad", adId: "shop-mca-1", dryRun: true, nowMs: algiersMs(2026, 12, 25, 20, 30),
    adsFile, state: defaultState(), skipSave: true,
  });
  assert.equal(draftResult.ok, false);
  assert.equal(draftResult.newsCount, 0);
  assert.ok(draftResult.notes.some((n) => n.includes("مسودة")), "يوضح لك أنه مسودة غير معتمدة");

  // اعتماده بعد استلام المال + list + price
  const approved = setSponsoredAdApproved(adsFile, "shop-mca-1", true);
  assert.equal(approved.approved, true);
  const rateSmall = computeAdRateCard({ views24h: 40 });
  const rateBig = computeAdRateCard({ views24h: 2000 });
  assert.ok(rateSmall.suggestedDzd < rateBig.suggestedDzd, "سعر المنشور يتدرج صعوداً مع متوسط المشاهدات الفعلية");
  assert.ok(rateBig.minDzd < rateBig.maxDzd);

  // نشر يدوي فعلي عبر runAutopost({mode:"ad"}) مع mock لـfetch داخل try/finally (لا أي شبكة خارج!)
  const stFile = path.join(dir, "state.json");
  const origFetch = globalThis.fetch;
  const netCalls = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    assert.ok(u.includes("api.telegram.org"), `ممنوع أي شبكة غير تيليجرام في اختبار الربح: ${u}`);
    const body = init && init.body ? JSON.parse(String(init.body)) : {};
    netCalls.push({ u, body });
    return mockResp(200, { ok: true, result: { message_id: 909 } });
  };
  let r1, r2, rAfterApproveLive;
  try {
    r1 = await runAutopost({
      mode: "ad", adId: "shop-mca-1", nowMs: algiersMs(2026, 12, 25, 20, 35),
      adsFile, stateFile: stFile, chatId: "@SportNews2300",
    });
    r2 = await runAutopost({
      mode: "ad", adId: "shop-mca-1", nowMs: algiersMs(2026, 12, 25, 21, 0),
      adsFile, stateFile: stFile, chatId: "@SportNews2300",
    });
  } finally {
    globalThis.fetch = origFetch;
  }

  assert.equal(r1.ok, true);
  assert.equal(r1.type, "ad");
  assert.equal(r1.count, 1);
  assert.equal(r1.newsCount, 0, "نشر الإعلان لا يُحسب ضمن أخبار القناة");
  assert.equal(r1.items.length, 1, "منشور الإعلان منشور مستقل واحد بلا أي خبر مرافق له");
  assert.equal(netCalls.length, 1, "رسالة واحدة فقط أُرسلت لتيليجرام");
  assert.ok(netCalls[0].u.endsWith("/sendMessage"), "الإعلان يُرسل عبر sendMessage مستقل");
  assert.equal(netCalls[0].body.chat_id, "@SportNews2300");
  assert.ok(netCalls[0].body.text.includes("إعلان ممول"));
  assert.ok(!netCalls[0].body.text.includes("2500"), "سعر الصفقة الذي يدفعه المعلن سرّك أنت ولا يظهر أبداً في المنشور!");
  assert.equal(netCalls[0].body.reply_markup.inline_keyboard[0][0].url, "https://mca-shop.example.com");

  const savedOnDisk = JSON.parse(fs.readFileSync(stFile, "utf8"));
  assert.ok(savedOnDisk.publishedAds && savedOnDisk.publishedAds["shop-mca-1"] > 0, "حُفظ إيصال النشر في ملف الحالة");

  // الجولة الثانية رُفضت ولم تُرسل شيئاً لأن نفس الإعلان لا يتكرر أبداً
  assert.equal(r2.ok, false);
  assert.equal(r2.count, 0);
  assert.equal(netCalls.length, 1, "نفس الإعلان لا يُرسل مرتين أبداً");
  assert.ok(r2.notes.some((n) => n.includes("سبق نشره")), "يخبرك بوضوح أن الإعلان نُشر من قبل");

  // الحذف ينظّف الملف
  removeSponsoredAdDraft(adsFile, "shop-mca-1");
  assert.equal(loadSponsoredAds(adsFile).length, 0);
});

import { createStarSubscriptionLink, validateStarSubscriptionInput } from "./lib/monetization.mjs";
import { runMonetizeCli } from "./monetize.mjs";

async function runMonetizeCliSafe(chatInput) {
  return runMonetizeCli(["star-link", "--chat", chatInput, "--stars", "100", "--dry-run"], {
    apiFn: async () => { throw new Error("should never reach network"); },
  });
}

await test("روابط الاشتراك الشهري بالنجوم (Star Subscriptions) لقناة خاصة فرعية: تحمي @SportNews2300 العامة، وقيم 30 يوماً الرسمية، وأخطاء واضحة للصلاحيات", async () => {
  // 1) قناتك الرئيسية العامة محمية مهما كانت صيغة كتابة المعرف — لا يمرّ أي اتصال شبكي!
  for (const mainVariant of ["@SportNews2300", "@sportnews2300", "https://t.me/SportNews2300", "t.me/sportnews2300", "sportnews2300"]) {
    const guardRes = await runMonetizeCliSafe(mainVariant);
    assert.equal(guardRes.ok, false, `يجب منع إنشاء اشتراك على القناة العامة عبر: ${mainVariant}`);
    assert.match(guardRes.error, /@SportNews2300|العامة|خاصة/);
  }
  assert.equal(validateStarSubscriptionInput({ chatId: "@SportNews2300", priceStars: 100 }).ok, false);
  assert.equal(validateStarSubscriptionInput({ chatId: "@vip-dz-test", priceStars: 0 }).ok, false, "السعر 0 مرفوض");
  assert.equal(validateStarSubscriptionInput({ chatId: "@vip-dz-test", priceStars: 10001 }).ok, false, "أكثر من 10000 نجمة مرفوض");
  assert.equal(validateStarSubscriptionInput({ chatId: "@vip-dz-test", priceStars: 10.5 }).ok, false, "الكسور العشرية مرفوضة في السعر");

  // 2) dryRun لا يلمس الشبكة ولا apiFn
  let apiCalled = 0;
  const dryRes = await createStarSubscriptionLink(
    { chatId: "@vip-dz-test", priceStars: 200, name: "اشتراك شهري الدرجة الأولى" },
    { dryRun: true, apiFn: async () => { apiCalled++; return { ok: true }; } }
  );
  assert.equal(dryRes.ok, true);
  assert.equal(dryRes.dryRun, true);
  assert.equal(dryRes.payload.chat_id, "@vip-dz-test");
  assert.equal(dryRes.payload.subscription_period, 2592000);
  assert.equal(dryRes.payload.subscription_price, 200);
  assert.equal(apiCalled, 0);

  // 3) استدعاء ناجح عبر fetch mock محصور بتيليجرام فقط داخل try/finally
  const origFetchStar = globalThis.fetch;
  const seenUrls = [];
  let seenBody = null;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    assert.ok(u.includes("api.telegram.org"), `لا اتصال خارج تيليجرام: ${u}`);
    seenUrls.push(u);
    seenBody = JSON.parse(String(init.body));
    return mockResp(200, { ok: true, result: { invite_link: "https://t.me/+AbCdEfGhIjKlMnOp", name: "اشتراك شهري الدرجة الأولى", subscription_period: 2592000, subscription_price: 200 } });
  };
  let realRes, deniedRes;
  try {
    realRes = await createStarSubscriptionLink({ chatId: "@vip-dz-test", priceStars: 200, name: "اشتراك شهري الدرجة الأولى" });
    // محاكاة حالة يرفض فيها تيليجرام بسبب نقص صلاحية can_invite_users:
    globalThis.fetch = async (url) => {
      assert.ok(String(url).includes("api.telegram.org"));
      return mockResp(200, { ok: false, description: "Bad Request: BOT_NOT_MEMBER_OR_NOT_ENOUGH_RIGHTS" });
    };
    deniedRes = await createStarSubscriptionLink({ chatId: "@vip-dz-test", priceStars: 200 });
  } finally {
    globalThis.fetch = origFetchStar;
  }

  assert.equal(realRes.ok, true);
  assert.equal(realRes.inviteLink, "https://t.me/+AbCdEfGhIjKlMnOp");
  assert.equal(realRes.subscriptionPeriodSec, 2592000, "مدة الاشتراك 30 يوماً بالضبط كما يشترط تيليجرام");
  assert.equal(seenUrls.length, 1);
  assert.ok(seenUrls[0].endsWith("/createChatSubscriptionInviteLink"), "تم استدعاء طريقة createChatSubscriptionInviteLink الرسمية");
  assert.equal(seenBody.subscription_period, 2592000);
  assert.equal(seenBody.subscription_price, 200);
  assert.equal(seenBody.name, "اشتراك شهري الدرجة الأولى");

  assert.equal(deniedRes.ok, false);
  assert.ok(typeof deniedRes.hint === "string" && deniedRes.hint.includes("دعوة المستخدمين"), "رسالة المساعدة تخبر المالك كيف يعطي البوت صلاحية الدعوة خطوة بخطوة");
});

await test("تكامل المحرك مع الإعلانات الممولة: عندها تُنشر كرسالة مستقلة بعد الأخبار ولا تدخل قالب الخبر ولا عدّاد newsCount، وبدون enableAds في اختبارات RSS لا تظهر", async () => {
  const nowMs = algiersMs(2026, 12, 27, 15, 0); // 15:00 الجزائر — ساعة نهارية نشطة
  const pubIso = "2026-12-27T14:30:00+01:00"; // قبل الموعد بنصف ساعة في نفس اليوم
  const paidAd = {
    id: "integr-ad-1",
    approved: true,
    advertiser: "متجر أطقم رياضية تجريبي",
    text: "تخفيض خاص بنسبة 25% على قمصان الأندية الرياضية الأصلية طوال الأسبوع الحالي فقط لزوار المحل.",
    url: "https://sponsor-offer.example.com/deal",
    buttonText: "رابط العرض",
    publishAt: pubIso,
  };
  const rssFixture = [{
    title: "ليفربول يستعد لمواجهة تشيلسي في قمة البريميرليغ الأسبوع الحالي",
    summary: "قمة كرة قدم مرتقبة في الدوري الإنجليزي الممتاز بين الفريقين على ملعب آنفيلد.",
    link: "https://www.kooora.com/integration-news-ad-test-1",
    canonicalLink: "https://www.kooora.com/integration-news-ad-test-1",
    timestamp: nowMs - 100000,
    categories: [],
    imageUrl: "",
    source: "كووورة",
    kind: "football",
  }];

  // (أ) وجود rssItems بلا enableAds: لا يرسل أي إعلان (حماية اختبارات الأخبار وضمان القنوات النظيفة افتراضياً!)
  const rOff = await runAutopost({
    mode: "auto", rssItems: rssFixture, fetchBodies: false, includeStatements: false,
    skipMatchCoverage: true, skipVideos: true, skipGrowth: true, skipOfficialLive: true,
    ads: [paidAd], nowMs, stateFile: path.join(tmpRoot, "ads-int-off.json"), chatId: "@SportNews2300", dryRun: true,
  });
  assert.equal(rOff.sponsoredAdCount, 0, "بلا enableAds (أو في الجولات الحية بلا rssItems) لا تتدخل الإعلانات في اختبارات rssItems");

  // (ب) مع enableAds:true على محاكاة جولة حية + fetch mock لتيليجرام فقط: خبر واحد منشور مع قالبه الخاص + إعلان واحد مستقل بعده
  const stFileInt = path.join(tmpRoot, "ads-int-on.json");
  const origFetchInt = globalThis.fetch;
  const sentBodies = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    assert.ok(u.includes("api.telegram.org"), `ممنوع أي اتصال شبكي خارجي في اختبار التكامل: ${u}`);
    if (u.endsWith("/sendMessage")) {
      sentBodies.push(JSON.parse(String(init.body)));
    }
    return mockResp(200, { ok: true, result: { message_id: 700 + sentBodies.length } });
  };
  let rOn;
  try {
    rOn = await runAutopost({
      mode: "auto", enableAds: true, ads: [paidAd],
      rssItems: rssFixture, fetchBodies: false, includeStatements: false,
      skipMatchCoverage: true, skipVideos: true, skipGrowth: true, skipOfficialLive: true,
      nowMs, stateFile: stFileInt, chatId: "@SportNews2300",
    });
  } finally {
    globalThis.fetch = origFetchInt;
  }

  assert.equal(rOn.ok, true);
  assert.equal(rOn.newsCount, 1, "خبر الكرة نُشر بالعدد الصحيح دون تدخل الإعلان في عدّاد الأخبار");
  assert.equal(rOn.sponsoredAdCount, 1, "الإعلان الممول المعتمد نُشر كرسالة مستقلة في الجولة الحية");
  assert.equal(sentBodies.length, 2, "رسالتان مستقلتان فقط: رسالة الخبر ثم رسالة الإعلان (لا دمج بينهما!)");

  const adMsg = sentBodies.find((m) => String(m.text || "").startsWith("📢 <b>إعلان ممول</b>"));
  const newsMsg = sentBodies.find((m) => m !== adMsg);
  assert.ok(adMsg && newsMsg, "رسالة إعلان مستقلة ورسالة خبر مستقلة وُجدتا فعلاً");
  assert.ok(!newsMsg.text.includes("إعلان ممول"), "منشور الخبر لا يحمل أي وسم إعلان");
  assert.ok(!newsMsg.text.includes("sponsor-offer.example.com") && !newsMsg.text.includes("رابط العرض"), "رابط المعلن وزره لم يتسرّبا إلى منشور الخبر");
  assert.equal(newsMsg.reply_markup, undefined, "منشور الخبر لا يحمل أزرار إعلان المعلن");

  assert.ok(adMsg.text.startsWith("📢 <b>إعلان ممول</b>"), "رسالة الإعلان منفصلة وموسومة بوضوح في أولها");
  assert.ok(adMsg.text.includes(paidAd.text.slice(0, 25)), "نص المعلن موجود في رسالته الخاصة");
  assert.equal(adMsg.reply_markup.inline_keyboard[0][0].url, "https://sponsor-offer.example.com/deal");

  // الجولة التالية بعد 20 دقيقة في نفس اليوم لا تعيد نشر الإعلان لأنه مُسجّل بالفعل
  const beforeSecondRunCount = sentBodies.length;
  const rSecond = await runAutopost({
    mode: "auto", enableAds: true, ads: [paidAd],
    rssItems: [], fetchBodies: false, includeStatements: false,
    skipMatchCoverage: true, skipVideos: true, skipGrowth: true, skipOfficialLive: true,
    nowMs: nowMs + 20 * 60 * 1000, stateFile: stFileInt, chatId: "@SportNews2300",
  });
  assert.equal(rSecond.sponsoredAdCount, 0, "نفس الإعلان المدفوع لا يتكرر في الجولة الموالية من السحابة");
  assert.equal(sentBodies.length, beforeSecondRunCount, "لم تصل أي رسالة تكرارية إضافية إلى القناة");
});

await test("الوضع التلقائي يحد من الرسائل المتتالية دون إبطاء جدولة النشر", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tg-auto-balanced-"));
  const stateFile = path.join(dir, "state.json");
  const base = NOW + 40 * 24 * 60 * 60 * 1000;
  const makeItem = (title, link, at) => ({
    title,
    summary: "خبر رياضي واقعي للاختبار مع نص مختصر ومفيد.",
    link,
    canonicalLink: link,
    timestamp: at - 60 * 1000,
    categories: [],
    imageUrl: "",
  });
  const originalFetch = globalThis.fetch;
  let apiCalls = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    assert.ok(u.includes("api.telegram.org"), `لا اتصال شبكي غير تيليجرام الوهمي: ${u}`);
    apiCalls++;
    return mockResp(200, { ok: true, result: { message_id: apiCalls } });
  };
  const common = {
    mode: "auto",
    maxNews: 3,
    fetchBodies: false,
    includeStatements: false,
    skipMatchCoverage: true,
    skipVideos: true,
    skipGrowth: true,
    skipOfficialLive: true,
    skipAds: true,
    stateFile,
    chatId: "@SportNews2300",
  };
  try {
    const first = await runAutopost({
      ...common,
      nowMs: base,
      rssItems: [
        makeItem("ريال مدريد يفوز على برشلونة في قمة الليغا", "https://example.com/balanced-1", base),
        makeItem("هالاند يسجل هدفاً في مانشستر سيتي", "https://example.com/balanced-2", base),
      ],
    });
    assert.equal(first.newsCount, 1, "حتى مع maxNews=3، auto ينشر خبراً واحداً فقط");
    assert.equal(apiCalls, 1, "لا رسائل متتالية داخل الجولة");

    const second = await runAutopost({
      ...common,
      nowMs: base + 5 * 60 * 1000,
      rssItems: [makeItem("ليفربول يستعد لمواجهة تشيلسي", "https://example.com/balanced-3", base + 5 * 60 * 1000)],
    });
    assert.equal(second.newsCount, 1, "الجدولة تبقى نشطة ولا يوجد فاصل طويل يوقف النشر");
    assert.equal(apiCalls, 2, "الجولة التالية تنشر خبراً جديداً دون انتظار 15 دقيقة");
  } finally {
    globalThis.fetch = originalFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(`\n🎉 جميع الاختبارات (${passed}) نجحت بنجاح! أخبار القناة تُنشر مختصرة ومريحة في منشور واحد (القصيرة كاملة والطويلة ~450–700 حرف حقائق فقط بلا حشو ولا متابعة)، وتشكيلات وأحداث بلا تكرار، وفيديوهات أهداف ومقاطع كروية أصلية MP4 داخل القناة.`);
