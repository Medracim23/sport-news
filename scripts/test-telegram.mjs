#!/usr/bin/env node
/**
 * اختبارات شاملة (بدون أي إنترنت خارجي أو حزم خارجية) لنظام النشر في تيليجرام — قناة أخبار ونتائج الكرة العالمية بلا توقف.
 * التشغيل: npm run test:telegram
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
  cleanArticleUrl,
  stripHtmlToPlain,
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
  fetchAllRssItems,
  RSS_SOURCES,
  NEWS_MAX_AGE_HOURS,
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

await test("الترتيب الدائم في كل ساعات اليوم هو الأخبار (والنصائح والمقالات لا تنافس الجدولة) ومصادر الأخبار متخصصة", () => {
  for (const h of [0, 5, 9, 13, 17, 21, 23]) {
    assert.deepEqual(preferredOrderForHour(h), ["news"], `في الساعة ${h} يجب أن يبقى العمل على الأخبار`);
  }
  assert.ok(RSS_SOURCES.length >= 4, "لدينا عدة مصادر كرة قدم متخصصة");
  assert.ok(RSS_SOURCES.some((s) => s.url.includes("footballco.com/kooora")), "تغذية كووورة العالمية مضافة");
  assert.ok(RSS_SOURCES.some((s) => s.url.includes("skynewsarabia.com/web/rss/sport")), "تغذية سكاي نيوز عربية رياضة مضافة");
  assert.ok(RSS_SOURCES.some((s) => s.url.includes("rt.com/rss/sport")), "تغذية RT الرياضة بالعربية مضافة");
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
      <link>https://www.kooora.com/%D9%83%D8%B1%D8%A9-%D9%82%D8%AF%D9%85/%D8%A3%D8%AE%D8%A8%D8%A7%D8%B1/%D8%AB%D9%86%D8%A7%D8%A6%D9%8A%D8%A9-%D8%B1%D8%A7%D8%A6%D8%B9%D8%A9-%D8%B1%D9%8A%D8%A7%D9%84-%D9%85%D8%AF%D8%B1%D9%8A%D8%AF/blt123456abcdef?utm_medium=feed&amp;utm_id=6p5bsxot7te8yick&amp;utm_source=none_ar</link>
      <guid>guid-w1</guid>
      <pubDate>${pub(-2 * 3600 * 1000)}</pubDate>
      <description><![CDATA[قدم ريال مدريد واحدة من أفضل مبارياته هذا الموسم في الليغا وتألق فينيسيوس وبيلينغهام بهدفين لكل منهما.]]></description>
      <media:content type="image/svg+xml" url="https://www.kooora.com/assets/images/kooora_logo.svg?v=1.112.1" />
      <media:content type="image/jpeg" url="https://images.kooora.com/real-madrid-win.jpg" />
    </item>
    <item>
      <title><![CDATA[هالاند على رادار برشلونة.. صفقة القرن تتحرك في الميركاتو]]></title>
      <link>https://www.kooora.com/news/haaland-barca-talks?utm_source=rss</link>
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
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>النهار أونلاين</title>
    <link>https://www.ennaharonline.com</link>
    <item>
      <title><![CDATA[جوفنتوس على بعد خطوة من ضم آيت نوري &amp; تعزيز الجبهة اليسرى]]></title>
      <link>https://www.ennaharonline.com/%d8%ac%d9%88%d9%81%d9%86%d8%aa%d9%88%d8%b3-%d8%b9%d9%84%d9%89-%d8%a8%d8%b9%d8%af-%d8%ae%d8%b7/</link>
      <pubDate>${pub(-4 * 3600 * 1000)}</pubDate>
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
      <title>مباراة في الرابطة الأولى شهدت أحداثاً قديمة جداً في الملاعب</title>
      <link>https://www.ennaharonline.com/very-old-match/</link>
      <pubDate>${pub(-20 * 3600 * 1000)}</pubDate>
      <description><![CDATA[مولودية الجزائر خاضت مواجهة تعود لعشرين ساعة خلت، وهي أقدم من نافذة أخبار اليوم لعدم نشرها وكأنها حديثة.]]></description>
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
      <description><![CDATA[تتجه أنظار عشاق كرة القدم إلى مدرجات العاصمة لمتابعة مباراة قوية في الرابطة الأولى الجزائرية.]]></description>
      <enclosure url="https://www.echoroukonline.com/wp-content/uploads/2026/12/crb-derby.jpg" type="image/jpeg" length="12345" />
    </item>
  </channel>
</rss>`;

await test("مُحلّل RSS يستخرج العنوان النظيف، الرابط العربي القصير بلا utm، ويتجاهل شعارات المواقع وملفات SVG", () => {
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
  assert.ok(!w1.link.includes("utm_") && w1.link.startsWith("https://www.kooora.com/"), "الرابط أصبح نظيفاً بلا روابط تتبع utm");
  const w1Post = composeNewsPost({ ...w1, bucket: "world-results" });
  assert.ok(stripHtmlToPlain(w1Post.caption).length < 700, `النص المرئي للكابشن قصير وواضح (${stripHtmlToPlain(w1Post.caption).length})`);
  const skyItems = parseRssFeed(skyXml, "سكاي نيوز عربية");
  const s2 = skyItems.find((i) => i.guid === "guid-s2");
  assert.equal(s2.imageUrl, "", "شعار sna_logo.png لا يُقبل كصورة مباراة (وسيأتي بديلاً من معاينة رابط المقال)");

  const cleanUrl = cleanArticleUrl("https://www.kooora.com/%D8%AE%D8%A8%D8%B1/test-123/?utm_medium=feed&utm_source=x&traffic_source=rss");
  assert.equal(cleanUrl, "https://www.kooora.com/%D8%AE%D8%A8%D8%B1/test-123");
});

await test("الفلاتر تمرّر كرة القدم العالمية ونتائجها بالعربية وتطرد اليد والملاكمة والمخدرات والحوادث ومخطط الأمن والسياسة والإنجليزية", () => {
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
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-w5")).ok, false, "خبر سياسي بعنوان رئيس نادٍ مرفوض");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-w6")).ok, false, "«مخطط أمني» لمباراة جزائرية مرفوض نهائياً!");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-w7")).ok, false, "العنوان الإنجليزي مرفوض");

  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-1")).ok, true, "خبر المولودية في أفريقيا يجب قبوله");
  assert.equal(classifyFootballItem(all.find((i) => i.link.includes("crbs-jsk"))).ok, true, "خبر قمة الرابطة الجزائرية الكروي يبقى مقبولاً");
  assert.equal(classifyFootballItem(all.find((i) => i.guid === "guid-rt1")).ok, true, "عنوان فيه دوري \"روشن\" بعلامات تنصيص يُقبل");
});

await test("الأخبار العالمية والنتائج والميركاتو في الصدارة (وليست 25 نقطة!) ونافذة الـ12 ساعة تمنع الأخبار القديمة والتكرار", () => {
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
  assert.ok(!list.some((i) => i.link.includes("very-old-match")), "خبر عمره 20 ساعة خارج نافذة 12 ساعة مرفوض");
  assert.ok(!list.some((i) => i.guid === "guid-crash"));
  assert.ok(!list.some((i) => i.link.includes("crime-news")));
  assert.ok(!list.some((i) => i.guid === "guid-w6"), "مخطط أمني لا يدخل القائمة أبداً");
  assert.ok(list.length >= 8, `يجب أن يكون لدينا تدفق كبير من الأخبار الكروية الصالحة (وجدنا ${list.length})`);

  // صدارة القائمة أخبار كرة قدم عالمية ونتائج وميركاتو وليست محلية تطغى على العالم
  assert.equal(list[0].scope, "world");
  assert.equal(list[0].bucket, "world-results", "خبر نتيجة المباراة العالمية الطازج يتصدر القائمة!");
  assert.ok(list[0].priority >= 160, "النتيجة العالمية تأخذ أعلى درجة أولوية وليس 25!");
  assert.ok(list.some((i) => i.bucket === "world-transfer" && i.priority >= 150), "خبر الميركاتو العالمي في المقدمة");
  assert.ok(list.slice(0, 5).every((i) => i.scope === "world"), "أول 5 أخبار في الدفعة عالمية حقيقية");

  // تسجيل الأخبار المرسلة يمنع إعادتها
  const firstBatchTitles = new Set(list.slice(0, 5).map((i) => i.title));
  for (const item of list.slice(0, 5)) {
    st.sentNews[item.canonicalLink] = NOW;
    st.sentNewsTitles.push({ title: item.title, ts: NOW });
  }
  const nextList = getEligibleNews(raw, st, NOW + 20 * 60 * 1000);
  assert.ok(!nextList.some((i) => firstBatchTitles.has(i.title)), "الأخبار التي نُشرت في الجولة الأولى لا تتكرر أبداً في الثانية!");
});

await test("تشابه عناوين الخبر نفسه يُكتشف بين المصادر والجولات ولا يكرر نتيجة نفس المباراة ولا القنوات الناقلة", async () => {
  assert.equal(titlesSimilar("ريال مدريد يسحق برشلونة بثلاثية في الكلاسيكو", "ريال مدريد يسحق برشلونة بثلاثية في الكلاسيكو"), true);
  assert.equal(titlesSimilar("تعيين جيلالي بهلول مدرباً جديداً لمولودية وهران", "موعد مباراة شبيبة القبائل وشباب بلوزداد في الجولة القادمة"), false);

  const { newsStoriesOverlap } = await import("./telegram-autopost.mjs");
  assert.equal(
    newsStoriesOverlap('ثنائية أليسون تقود أستون فيلا "المنقوص" إلى الفوز على تشيلسي', 'رغم النقص العددي.. أستون فيلا يهزم تشيلسي بثنائية'),
    true,
    "نفس نتيجة أستون فيلا وتشيلسي بصياغتين مختلفتين من مصدرين تُعد خبراً واحداً"
  );
  assert.equal(
    newsStoriesOverlap('الهلال يكتسح الرياض برباعية وينفرد بصدارة دوري روشن', '8 أهداف في تعادل مثير بين الاتحاد والشباب بدوري روشن'),
    false,
    "مباراتان مختلفتان في نفس الدوري لا تُدمجان أبداً!"
  );
  assert.equal(
    classifyFootballItem({ title: "جدول مباريات الدوري الإسباني 2026-2027.. القنوات الناقلة والترتيب", summary: "برشلونة وريال مدريد" }).ok,
    false,
    "صفحة القنوات الناقلة التكرارية لا تُنشر كخبر حصري"
  );
});

await test("طول المنشور المصوّر (كابشن) لا يتجاوز 1024 حرفاً حتى مع روابط طويلة وعناوين ضخمة", () => {
  const longItem = {
    title: "عنوان طويل جداً ".repeat(40),
    summary: "جملة اختبارية طويلة يجب قصّها بشكل نظيف دون كسر وسم التنسيق. ".repeat(25),
    link: "https://example.com/" + "x".repeat(800),
    sourceName: "صحيفة تجريبية رياضية",
    bucket: "world-results",
  };
  const p = composeNewsPost(longItem);
  assert.ok(stripHtmlToPlain(p.caption).length <= 1024, `النص المرئي للكابشن طوله ${stripHtmlToPlain(p.caption).length}`);
  assert.ok(p.caption.includes("<b>") && p.caption.includes("</b>"));
  const tagBalance = (txt, tagName) =>
    (txt.match(new RegExp(`<${tagName}(?:\\s[^>]*)?>`, "g")) || []).length === (txt.match(new RegExp(`</${tagName}>`, "g")) || []).length;
  assert.ok(tagBalance(p.caption, "b") && tagBalance(p.caption, "a"), "لا توجد وسوم HTML مكسورة أو مفتوحة");

  for (const t of loadTips()) {
    assert.ok(composeTipPost(t, "https://almudraj.pages.dev").caption.length <= 1024);
  }
  for (const a of loadSiteArticles()) {
    assert.ok(composeArticlePost(a, "https://almudraj.pages.dev").caption.length <= 1024);
  }
});

await test("حماية التاريخ: «معاينة مباراة 22 ديسمبر» لا تُرسل في 30 ديسمبر ولا تُكرر أبداً بعد يومها", () => {
  const articles = loadSiteArticles();
  const dec30 = Date.parse("2026-12-30T20:00:00+01:00");
  const st = defaultState();
  const eligibleDec30 = getEligibleArticles(articles, st, dec30);
  assert.ok(!eligibleDec30.some((a) => a.slug === "crb-jsk-dec22-preview"), "لا يجوز نشر معاينة 22 ديسمبر في 30 ديسمبر!");
  assert.ok(!eligibleDec30.some((a) => a.slug === "usma-mca-algiers-derby-dec25-2026"), "لا يجوز نشر مقال ديربي 25 ديسمبر في 30 ديسمبر!");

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

await test("محاكاة كاملة: دفعة أخبار عالمية متواصلة -> فشل الصورة يتحول لنص بمعاينة كبيرة -> ذاكرة بلا تكرار -> tip/article يدويان فقط", async () => {
  const fixtureDir = path.join(tmpRoot, "fixtures");
  fs.mkdirSync(fixtureDir, { recursive: true });
  // ترتيب الملفات feed-1..feed-6 مطابق لترتيب RSS_SOURCES الحالي!
  const sourceCountByFile = {
    1: worldXml,     // كووورة
    2: skyXml,       // سكاي نيوز عربية
    3: rtXml,        // RT الرياضة
    4: franceXml,    // فرانس24
    5: ennaharXml,   // النهار أونلاين
    6: echoroukXml,  // الشروق أونلاين
  };
  for (const [idx, xml] of Object.entries(sourceCountByFile)) {
    fs.writeFileSync(path.join(fixtureDir, `feed-${idx}.xml`), xml, "utf8");
  }
  process.env.RSS_FIXTURE_DIR = fixtureDir;

  const calls = [];
  let simulatePhotoFail = false;
  let simulateMembershipBlock = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (simulateMembershipBlock) {
      return { ok: false, status: 403, json: async () => ({ ok: false, description: "Forbidden: bot is not a member of the channel chat" }) };
    }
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

    // 1) تشغيل تلقائي (mode=auto) يرسل دفعة أخبار عالمية جديدة وليس خبراً واحداً فقط!
    const r1 = await runAutopost({ mode: "auto", maxNews: 4, newsGapMs: 0, nowMs: NOW, stateFile, siteUrl: "https://almudraj.pages.dev" });
    assert.equal(r1.ok, true);
    assert.equal(r1.type, "news");
    assert.ok(r1.items.length >= 3, `يجب أن يرسل دفعة أخبار عالمية في الجولة (أرسل ${r1.items.length})`);
    assert.equal(calls.length, r1.items.length, "كل خبر في الدفعة أُرسل مرة واحدة");
    assert.equal(calls[0].body.chat_id, DEFAULT_CHAT_ID);
    assert.ok(calls.every((c) => !c.body.text || c.body.text.includes("https://t.me/SportNews2300")), "رابط القناة موجود دائماً");
    assert.ok(calls.every((c) => (c.method === "sendPhoto" && c.body.caption.includes("https://t.me/SportNews2300")) || c.method === "sendMessage"));

    // 2) جولة ثانية بالمصادر نفسها تنشر «البقية» غير المنشورة فقط وبلا تكرار، ثم عند نفاد الجديد تهدأ ولا تملأ القناة بالقوالب!
    const sentTitlesRound1 = new Set(r1.items.map((it) => it.title));
    const r2a = await runAutopost({ mode: "auto", maxNews: 15, newsGapMs: 0, nowMs: NOW + 15 * 60 * 1000, stateFile });
    assert.equal(r2a.ok, true);
    assert.ok(Array.isArray(r2a.items), "الجولة الثانية تنشر ما تبقى من أخبار كرة قدم جديدة");
    for (const it of r2a.items) {
      assert.ok(!sentTitlesRound1.has(it.title), `لم تتكرر العناوين المرسلة سابقاً: ${it.title}`);
    }
    assert.equal(r2a.items[0].bucket, "world-football", "أخبار الكرة العالمية في رأس الجولة الثانية");
    const firstLocalIdx = r2a.items.findIndex((it) => it.bucket === "algeria-league");
    const lastWorldIdx = r2a.items.reduce((acc, it, idx) => (it.scope === "world" ? idx : acc), -1);
    assert.ok(firstLocalIdx === -1 || firstLocalIdx > lastWorldIdx, "تظهر الأخبار الجزائرية بعد الأخبار العالمية لا قبلها");

    const beforeSecond = calls.length;
    const r2b = await runAutopost({ mode: "auto", maxNews: 15, newsGapMs: 0, nowMs: NOW + 16 * 60 * 1000, stateFile });
    assert.equal(r2b.ok, true);
    assert.equal(r2b.type, "none", "بعد نفاد كل الأخبار الجديدة → هدوء وانتظار خبر حقيقي جديد، لا تكرار ولا قوالب فارغة!");
    assert.equal(calls.length, beforeSecond, "لم تُرسل أي رسالة مكررة أو نصائح بديلة!");

    // 3) عندما تصل أخبار جديدة (بعد 25 دقيقة) تظهر في التغذية، الجولة التالية تنشر الجديد وحده!
    const rawAll = (await fetchAllRssItems(RSS_SOURCES, { fixtureDir })).map((it) =>
      it.title.includes("مورينيو")
        ? {
            ...it,
            title: "رسمياً: برشلونة تتعاقد مع موهبة مغربية جديدة في صفقة مدوية بضم برشلونة",
            link: "https://www.kooora.com/news/new-deal-test-999",
            canonicalLink: "https://www.kooora.com/news/new-deal-test-999",
            timestamp: NOW + 20 * 60 * 1000,
          }
        : it
    );
    const r3 = await runAutopost({ mode: "news", maxNews: 2, newsGapMs: 0, nowMs: NOW + 25 * 60 * 1000, stateFile, rssItems: rawAll });
    assert.equal(r3.ok, true);
    assert.equal(r3.type, "news");
    assert.ok(r3.items.length >= 1, "يستأنف النشر فور وصول أخبار جديدة");

    // 4) محاكاة فشل الصورة في منشور خبر لا يملك صورة: sendPhoto لا يُستدعى ويُرسل النص مع معاينة رابط كبيرة!
    simulatePhotoFail = true;
    const beforeCount = calls.length;
    await runAutopost({ mode: "tip", nowMs: NOW + 3600000, stateFile });
    const tipCalls = calls.slice(beforeCount);
    assert.ok(tipCalls.some((c) => c.method === "sendMessage" && c.body.text.length > 80), "وضع tip اليدوي يعمل دائماً مع الاحتياط النصي عند فشل الصورة");
    simulatePhotoFail = false;

    // 5) إرسال مقال محدد يدوياً ثم التأكد من تسجيله في الذاكرة
    const specSlug = "football-formations-simple-guide";
    const rA = await runAutopost({ articleSlug: specSlug, nowMs: NOW + 7200000, stateFile });
    assert.equal(rA.ok, true);
    assert.ok(rA.title.includes("4-3-3") || rA.title.includes("الخطط"));

    // 6) وضع dry-run لا يغيّر الملف ولا يرسل شيئاً ويعرض أخباراً مختلفة لا نفس العنوان مراراً!
    const freshFeedForDry = [
      ...rawAll.map((it, idx) => ({ ...it, link: `https://example-world.test/dry-${idx}`, canonicalLink: `https://example-world.test/dry-${idx}`, sentMark: undefined })),
    ];
    // نعطي عناوين كروية عالمية مختلفة لتجربة التنوع في المعاينة
    const dryTitles = [
      "مانشستر سيتي يفوز على أرسنال بهدف نظيف في الدوري الإنجليزي",
      "ليفربول يهزم تشيلسي بثلاثية رائعة في آنفيلد",
      "مبابي يقود باريس سان جيرمان للفوز في دوري الأبطال",
      "هالاند يسجل رباعية في مباراة الدوري الألماني",
    ];
    freshFeedForDry.slice(0, 4).forEach((it, i) => {
      it.title = dryTitles[i];
      it.summary = dryTitles[i];
    });
    const before = fs.readFileSync(stateFile, "utf8");
    const callsBeforeDry = calls.length;
    const dryRes = await runAutopost({ mode: "auto", maxNews: 4, nowMs: NOW + 3600000, stateFile, dryRun: true, rssItems: freshFeedForDry });
    assert.equal(dryRes.type, "news");
    assert.equal(new Set(dryRes.items.map((x) => x.title)).size, dryRes.items.length, "كل أخبار المعاينة مختلفة ولا تتكرر نفس العنوان");
    assert.equal(fs.readFileSync(stateFile, "utf8"), before, "dry-run لا يكتب الذاكرة");
    assert.equal(calls.length, callsBeforeDry, "dry-run لا يتصل بالشبكة إطلاقاً");

    // 7) عطل تغذية واحدة لا يوقف بقية المصادر
    fs.writeFileSync(path.join(fixtureDir, "feed-3.xml"), "<html><body>403 Forbidden Challenge</body></html>", "utf8");
    const fetched = await fetchAllRssItems(RSS_SOURCES, { fixtureDir });
    assert.ok(fetched.length > 0, "حتى عند تعطّل أحد المصادر يستمر عمل المصادر الأخرى");

    // 8) إن أُزيل البوت من القناة مؤقتاً، لا تسجّل الأخبار غير المرسلة في الذاكرة ولا تتوقف الجدولة
    simulateMembershipBlock = true;
    const freshForBlocked = dryTitles.slice(0, 3).map((t, i) => ({
      title: `مباراة عالمية ${t} رقم ${i}`,
      summary: t,
      link: `https://example-world.test/blocked-${i}`,
      canonicalLink: `https://example-world.test/blocked-${i}`,
      sourceName: "كووورة",
      sourceKind: "football",
      timestamp: NOW + 8 * 3600000,
    }));
    const rBlocked = await runAutopost({ mode: "auto", maxNews: 3, newsGapMs: 0, nowMs: NOW + 9 * 3600000, stateFile, rssItems: freshForBlocked });
    simulateMembershipBlock = false;
    assert.equal(rBlocked.ok, true, "المهمة تبقى ناجحة بهدوء ولا تُظهر X أحمر مخيف");
    assert.equal(rBlocked.type, "none");
    assert.ok(rBlocked.blockedReason.includes("not a member"), "يحفظ سبب الحظر مؤقتاً للتنبيه");
    const stAfterBlocked = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    for (const it of freshForBlocked) {
      assert.ok(!stAfterBlocked.sentNews[it.canonicalLink], "الخبر غير المرسل لا يُحفظ في الذاكرة ليُنشر بمجرد عودة البوت للإشراف!");
    }

    process.env.TELEGRAM_BOT_TOKEN = baseToken || "";
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.RSS_FIXTURE_DIR;
  }
});

await test("أخبار التغذية المصوّرة تُرسل بصورة sendPhoto وتفضّل معاينة الرابط الكبيرة عند غياب صورة", () => {
  const fItems = parseRssFeed(franceXml, "فرانس24");
  const mca = fItems.find((x) => x.guid === "guid-1");
  const postWithImage = composeNewsPost({ ...mca, bucket: "africa-caf" });
  assert.equal(postWithImage.imageUrl, "https://s.france24.com/media/display/mca-test.jpg");
  assert.equal(postWithImage.disablePreview, true);
  assert.ok(postWithImage.text.includes("المصدر: فرانس24"));

  const postNoImage = composeNewsPost({ ...mca, imageUrl: "", bucket: "world-football" });
  assert.equal(postNoImage.disablePreview, false, "بلا صورة مباشرة نُظهر بطاقة الرابط الكبيرة ليظهر توقيع صورة الخبر الحقيقية");
});

await test("تنظيف ملخصات يمكن أن تكون فيها وسوم HTML وروابط خارجية مزعجة وروابط «اقرأ أيضاً»", () => {
  const s = cleanSummary("<p>فاز الفريق الجزائري بلقب رائع. <a href='https://evil.example'>اضغط هنا</a></p>The post Test appeared first on Site.");
  assert.ok(s.includes("فاز الفريق الجزائري بلقب رائع."));
  assert.ok(!s.includes("<p>") && !s.includes("http"));

  const koooraLike = cleanSummary(
    "<p>أعلن برشلونة رسمياً التعاقد مع اللاعب في صفقة تاريخية ستغير شكل الفريق الكتالوني تماماً هذا الموسم حسب البيان الرسمي.</p><p><a href='https://www.kooora.com/x'>اقرأ أيضا: 8 أهداف لا تستر العيوب</a></p>",
    "",
    300
  );
  assert.ok(koooraLike.includes("أعلن برشلونة رسمياً"));
  assert.ok(!koooraLike.includes("اقرأ أيضا"), "لا نُدرج روابط «اقرأ أيضاً» داخل ملخص الخبر المنشور");
});

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(`\n🎉 جميع الاختبارات (${passed}) نجحت بنجاح! البوت جاهز لضخ أخبار الكرة العالمية والنتائج بلا توقف.`);
