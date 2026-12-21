import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle, ExternalLink, ShieldAlert, Smartphone, Send, Rss, Code2 } from "lucide-react";
import { siteConfig } from "@/config/site";
import { CopyBlock } from "@/components/copy-block";

export const metadata: Metadata = {
  title: "لوحة تفعيل الموقع للمالك (خاصة بك ولا تُفهرس في Google)",
  robots: { index: false, follow: false, nocache: true },
};

const articleTemplate = `---
title: "اكتب عنوان الخبر هنا بشكل جذاب وواضح"
excerpt: "اكتب هنا ملخصاً من سطرين عن الخبر يظهر في بطاقات الموقع وعلى القنوات."
category: "local"
date: "2026-12-22T10:00:00+01:00"
author: "فريق تحرير المدرج"
image: "/images/news/derby-stadium-lights.jpg"
imageAlt: "وصف مختصر للصورة بالعربية"
featured: false
tags: ["الرابطة الأولى", "كرة القدم"]
---
ابدأ كتابة الفقرة الأولى من الخبر هنا. اترك سطراً فارغاً بين كل فقرة والتي تليها حتى تظهر بشكل جميل في الصفحة.

## اكتب عنواناً فرعياً للموضوع

هنا تكمل تفاصيل الخبر بالمعلومات الدقيقة والمواعيد.

- يمكنك وضع نقاط مرتبة بهذا الشكل
- نقطة ثانية
- نقطة ثالثة

> يمكنك وضع اقتباس مهم أو ملاحظة للمشجعين هنا لكي تظهر في صندوق ملون جميل.
`;

const configSnippet = `  // في ملف src/config/site.ts غيّر ما بين علامتي التنصيص فقط:
  whatsappNumber: "213555123456", // رقمك بالصيغة الدولية بدون + (مثال توضيحي — ضع رقمك أنت)
  email: "your-real-email@gmail.com", // بريدك الحقيقي
  telegramUrl: "https://t.me/your_channel_username", // رابط قناتك العام
`;

export default function SetupPage() {
  const checks = [
    {
      done: Boolean(siteConfig.whatsappNumber),
      title: "رقم واتساب للتواصل مع المعلنين",
      desc: siteConfig.whatsappNumber
        ? "تم ضبط رقم واتساب وسيظهر زر الإرسال المباشر في صفحة أعلن معنا."
        : "لم تضف رقم واتساب بعد — حالياً يعمل النموذج عبر البريد الإلكتروني وزر «نسخ نص الطلب».",
    },
    {
      done: siteConfig.email !== "contact@example.com" && Boolean(siteConfig.email),
      title: "بريد إلكتروني حقيقي لغرفة الأخبار",
      desc:
        siteConfig.email !== "contact@example.com"
          ? `البريد الحالي: ${siteConfig.email}`
          : "البريد الحالي هو بريد تجريبي (contact@example.com). استبدله ببريدك في src/config/site.ts حتى تستقبل رسائل المعلنين!",
    },
    {
      done: Boolean(siteConfig.telegramUrl),
      title: "رابط قناتك على تيليجرام",
      desc: siteConfig.telegramUrl
        ? `سيظهر زر قناتك للزوار في الموقع وفي كل المقالات. الرابط: ${siteConfig.telegramUrl}`
        : "لم تضف رابط القناة بعد — الموقع لا يعرض روابط فارغة للزوار (هذا جيد!). ضع الرابط ليظهر زر الانضمام للقناة تلقائياً في الواجهة والهيدر.",
    },
    {
      done: Boolean(siteConfig.adsenseClientId),
      title: "ربط Google AdSense (آخر خطوة بعد القبول)",
      desc: siteConfig.adsenseClientId
        ? "تم إضافة كود AdSense — تأكد أنه معرّفك الرسمي بصيغة ca-pub-..."
        : "غير مفعّل حالياً (وهذا هو الصحيح لموقع جديد!). أماكن الإعلانات تعمل بوضع «مساحة رعاية متاحة» لجذب المعلنين المحليين.",
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="rounded-3xl bg-brand-950 p-7 text-white sm:p-10">
        <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-brand-950">صفحة خاصة بمالك الموقع فقط</span>
        <h1 className="mt-4 text-2xl font-black sm:text-4xl">لوحة التفعيل ودليلك للتشغيل بنفسك (بدون برمجة)</h1>
        <p className="mt-3 text-sm leading-7 text-emerald-100">
          هذه الصفحة غير مدرجة في Google (مخفية عن محركات البحث) ولا يوجد رابط لها في القوائم العامة للزوار. احتفظ برابطها الخاص بك!
          الموقع جاهز 100% تقنياً — تبقى لك 4 إعدادات بسيطة لكي يتحول من نموذج جاهز إلى مشروعك التجاري الحقيقي.
        </p>
      </div>

      {/* قائمة الفحص التلقائي */}
      <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-black text-slate-900">1) فحص إعداداتك الحالية تلقائياً</h2>
        <div className="mt-5 space-y-4">
          {checks.map((item, i) => (
            <div
              key={i}
              className={`flex items-start gap-3 rounded-2xl p-4 ${
                item.done ? "border border-emerald-200 bg-emerald-50/50" : "border border-amber-200 bg-amber-50/50"
              }`}
            >
              {item.done ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              )}
              <div>
                <p className="text-sm font-black text-slate-900">{item.title}</p>
                <p className="mt-1 text-xs leading-6 text-slate-600">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-slate-500">
          ملاحظة: بعد تعديل ملف الإعدادات ونشره، قد يستغرق ظهور التغيير على الموقع المنشور عبر الإنترنت من دقيقة إلى 3 دقائق حسب سرعة إعادة البناء.
        </p>
      </section>

      {/* تعديل site.ts بدون كود */}
      <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <Code2 className="h-6 w-6 text-brand-700" />
          2) كيف تضيف رابط قناتك ورقمك وبريدك (من هاتفك في 3 دقائق)
        </h2>
        <ol className="mt-4 list-decimal space-y-3 pr-5 text-sm leading-8 text-slate-700">
          <li>
            افتح مستودع المشروع في موقع <strong>GitHub</strong> من متصفح هاتفك أو حاسوبك (ادخل إلى <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">src</code> ثم <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">config</code> ثم اضغط على الملف <strong dir="ltr">site.ts</strong>).
          </li>
          <li>
            اضغط على <strong>رمز القلم ✏️ (Edit this file)</strong> في أعلى يسار نص الملف.
          </li>
          <li>
            عدّل القيم الموجودة بين علامتي التنصيص <code>""</code> فقط دون مسح الأقواس أو الفواصل <code>,</code>. لا تضع التوكن هنا أبداً!
          </li>
          <li>
            اضغط على زر <strong>Commit changes</strong> الأخضر، ثم اضغط على <strong>Commit changes</strong> مرة ثانية للتأكيد.
          </li>
        </ol>
        <p className="mt-4 text-xs font-bold text-brand-800">مثال لكيفية ملء الأرقام والروابط:</p>
        <CopyBlock text={configSnippet} buttonLabel="نسخ سطر الرابط والرقم لتعديلهما" />
      </section>

      {/* كتابة مقال جديد */}
      <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <Smartphone className="h-6 w-6 text-brand-700" />
          3) كيف تنشر خبراً جديداً في دقيقة من هاتفك؟
        </h2>
        <ol className="mt-4 list-decimal space-y-3 pr-5 text-sm leading-8 text-slate-700">
          <li>
            اذهب في GitHub إلى مجلد <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold">content/articles</code> (هذا هو مجلد كل مقالات الموقع).
          </li>
          <li>
            اضغط على زر <strong>Add file</strong> ثم اختر <strong>Create new file</strong>.
          </li>
          <li>
            سمِّ الملف باسم إنجليزي قصير بلا مسافات وينتهي بـ <code dir="ltr">.md</code> — مثال: <code dir="ltr">jsb-match-news.md</code>. (هذا الاسم يصبح رابط المقال: <code dir="ltr">/news/jsb-match-news</code>).
          </li>
          <li>
            اضغط الزر أدناه لنسخ قالب المقال، ثم الصقه في المحرر وعدّل <code>title</code> (العنوان)، <code>excerpt</code> (الملخص) والنص.
          </li>
          <li>
            <strong>قسم <code>category</code>:</strong> اختر واحداً فقط من هذه الكلمات الإنجليزية حسب نوع خبرك واترك بقية الأسماء كما هي:
            <br />
            <code>local</code> (الرابطة الأولى والكرة المحلية) • <code>africa</code> (الكرة الأفريقية) • <code>national</code> (المنتخبات) • <code>analysis</code> (تحليلات) • <code>gear</code> (معدات ولياقة).
          </li>
          <li>
            <strong>مسودة خفية قبل النشر:</strong> تقدر تضيف سطر <code>draft: true</code> في بداية الملف ليحفظه الموقع دون أن يراه القارئ، وعندما تريد نشره احذف هذا السطر!
          </li>
          <li>اضغط <strong>Commit changes</strong> وستجد خبرك تلقائياً في الصفحة الرئيسية وفي القسم وفي RSS وسيتم إرساله لقناتك حسب الربط أدناه.</li>
        </ol>

        <h3 className="mt-6 text-base font-black text-slate-800">اختر أي صورة من صور موقعنا الجاهزة لاستعمالها في خبرك الجديد:</h3>
        <p className="mt-1 text-xs leading-6 text-slate-500">
          هذه صور محلية مرخصة للموقع ولا تتطلب تنزيل أو رفع صور من الإنترنت. ضع واحدة من المسارات التالية بعد كلمة <code>image:</code>:
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { path: "/images/news/derby-stadium-lights.jpg", label: "ملعب ومدرجات ليلية" },
            { path: "/images/news/caf-africa-night-match.jpg", label: "أجواء الكرة الأفريقية" },
            { path: "/images/news/womens-football-trophy-journey.jpg", label: "كرة القدم النسوية" },
            { path: "/images/news/ligue1-action-generic.jpg", label: "لاعبون وكرة في الهواء" },
            { path: "/images/news/turf-boots-gear.jpg", label: "أحذية التورف" },
            { path: "/images/news/tactics-chalkboard.jpg", label: "تكتيك وسبورة تدريبية" },
            { path: "/images/news/warmup-fitness-cones.jpg", label: "إحماء وتمارين" },
          ].map((img) => (
            <div key={img.path} className="rounded-xl border border-slate-200 bg-white p-2 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.path} alt={img.label} className="h-20 w-full rounded-lg object-cover" />
              <p className="mt-2 text-[11px] font-bold text-slate-700">{img.label}</p>
              <code dir="ltr" className="mt-1 block break-all text-[10px] text-emerald-700">
                {img.path}
              </code>
            </div>
          ))}
        </div>

        <div className="mt-7">
          <p className="mb-2 text-sm font-black text-slate-800">القالب الكامل للنسخ:</p>
          <CopyBlock text={articleTemplate} />
        </div>
      </section>

      {/* ربط القناة بالتوكن أو بدونه */}
      <section className="mt-8 space-y-6">
        <div className="rounded-3xl border-2 border-amber-300 bg-amber-50 p-6">
          <p className="flex items-center gap-2 text-base font-black text-amber-950">
            <ShieldAlert className="h-6 w-6 text-amber-600" />
            قاعدة ذهبية: أين تضع التوكن ولا أين تضعه؟
          </p>
          <p className="mt-2 text-sm leading-8 text-amber-900">
            <strong>ممنوع</strong> وضع توكن البوت داخل ملف <code>.md</code> أو <code>site.ts</code> أو إرساله لنا في المحادثة! لأن هذه الملفات تحفظ في الكود وتصبح قابلة للقراءة من أي شخص (وأي شخص يمسك التوكن يستطيع استخدام بوتك).
            التوكن يُوضع فقط في <strong>GitHub Secrets (الخزنة المشفرة الخاصة بحسابك)</strong>، وهي الطريقة الآمنة المعتمدة في السكربتات المرفقة مع المشروع.
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <Rss className="h-6 w-6 text-emerald-600" />
            4) الطريقة الأسهل (بدون توكن ولا برمجة): أخبار موقعك تنزل تلقائياً في قناتك
          </h2>
          <p className="mt-3 text-sm leading-8 text-slate-700">
            بنينا لك «خلاصة أخبار RSS» تلقائية في موقعك على العنوان:{" "}
            <code dir="ltr" className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
              https://رابط-موقعك/feed.xml
            </code>
            . هذه الميزة تسمح للروبوتات المعروفة على تيليجرام بمراقبة موقعك كل دقائق وإرسال كل مقال جديد إلى مشتركيك الـ30 (وكل من ينضم مستقبلاً) تلقائياً!
          </p>
          <ol className="mt-4 list-decimal space-y-3 pr-5 text-sm leading-8 text-slate-700">
            <li>تأكد أولاً من نشر الموقع على الإنترنت برابط حقيقي (مثل رابط Vercel الذي يكون فيه <code>/feed.xml</code> يفتح ويُظهر قائمة مقالات).</li>
            <li>
              افتح تطبيق <strong>تيليجرام</strong> وابحث في شريط البحث عن بوت موثوق لنشر RSS (مثل <code>@TheFeedReaderBot</code> — تأكد من توفره وعدد مستخدميه الكبير في صفحته الرسمية قبل الاعتماد عليه، لأن البوتات قد تتغير أسماؤها).
            </li>
            <li>
              أضف هذا البوت إلى قناتك وأعطِه رتبة «مشرف» (Administrator) لكن <strong>امنحه فقط صلاحية نشر الرسائل (Post Messages)</strong> وأوقف عنه صلاحية «إضافة مشرفين آخرين (Add administrators)» لكي تبقى إدارة قناتك في يدك وحدك!
            </li>
            <li>أرسل للبوت في محادثتك الخاصة معه أمر الاشتراك برابط RSS الخاص بموقعك كما يشرحه لك البوت داخل رسائله.</li>
          </ol>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <Send className="h-6 w-6 text-sky-500" />
            5) الطريقة الاحترافية ببوتك أنت: نشر بإشعار منسق عبر GitHub Actions بسرية كاملة
          </h2>
          <p className="mt-3 text-sm leading-8 text-slate-700">
            جهزنا لك سكربت برمجي ومهمة تلقائية على GitHub تقرأ أي مقال جديد تنشئه في مجلد المقالات وتبعثه إلى قناتك بشكل منسق وزر لرابط المقال. وتُعمل فقط عند <strong>إضافة ملف مقال جديد</strong> في الفرع الرئيسي <code>main</code> (حتى لو صححت خطأً بسيطاً في مقال قديم فلن يُعاد إرساله لمنع إزعاج مشتركيك).
          </p>
          <ol className="mt-4 list-decimal space-y-3 pr-5 text-sm leading-8 text-slate-700">
            <li>
              افتح بوت <code>@BotFather</code> داخل تيليجرام وأرسل له <code>/newbot</code>، اختر اسماً لبوتك (مثلاً «أخبار المدرج بوت») وباسم مستخدم ينتهي بـ <code>bot</code> مثل <code>AlmudrajNewsBot</code>. سيرسل لك بعدها رسالة فيها <strong>Token</strong> (التوكن الطويل السري).
            </li>
            <li>
              اذهب إلى صفحة مستودعك على GitHub ← اضغط <strong>Settings</strong> (الإعدادات) ← من القائمة الجانبية اختر <strong>Secrets and variables</strong> ثم <strong>Actions</strong>.
            </li>
            <li>
              في تبويب <strong>Secrets</strong> اضغط <strong>New repository secret</strong> وأنشئ سرّين:
              <br />• الأول اسمه بالضبط: <code dir="ltr" className="bg-slate-100 px-1 font-bold">TELEGRAM_BOT_TOKEN</code> وقيمته هي التوكن الذي أعطاك إياه BotFather.
              <br />• الثاني اسمه بالضبط: <code dir="ltr" className="bg-slate-100 px-1 font-bold">TELEGRAM_CHAT_ID</code> وقيمته هي معرّف قناتك مثل <code>-1001234567890</code> (لقنوات تيليجرام العامة يمكنك استخدام اسم قناتك المسبوق بـ <code>@</code> مثل <code>@YourChannelUsername</code> وهو أسهل ولا يحتاج أرقاماً طويلة!).
            </li>
            <li>
              انقل إلى تبويب <strong>Variables</strong> المجاور واضغط <strong>New repository variable</strong> باسم <code dir="ltr" className="bg-slate-100 px-1 font-bold">SITE_URL</code> وضع قيمته رابط موقعك على الإنترنت (مثلاً <code>https://almudraj.vercel.app</code> بدون شرطة مائلة في آخره).
            </li>
            <li>
              تأكد أنك تضيف مقالاتك الجديدة في الفرع <strong>main</strong> (أو ادمجها من فرعك الحالي إلى main عندما تريد النشر النهائي). لإرسال مقال قديم موجود بالفعل بشكل يدوي: اذهب لتبويب <strong>Actions</strong> في GitHub ← اختر مهمة «نشر مقالات الموقع في قناة تيليجرام» ← اضغط <strong>Run workflow</strong> ← اكتب مسار الملف كاملاً (مثال: <code dir="ltr">content/articles/crb-jsk-dec22-preview.md</code>) ثم أرسل!
            </li>
          </ol>
          <p className="mt-4 rounded-xl bg-sky-50 p-4 text-xs leading-6 text-sky-900">
            ملاحظة مهمة: لكي يستطيع البوت النشر في القناة، يجب إضافة بوتك أنت كـ«مشرف» (Administrator) داخل قناتك في إعدادات القناة → المشرفون → إضافة مشرف → ابحث عن اسم البوت الذي اخترته.
          </p>
        </div>
      </section>

      {/* النشر مجانا على Vercel */}
      <section className="mt-8 rounded-3xl bg-slate-900 p-6 text-white sm:p-8">
        <h2 className="text-xl font-black">6) كيف ترفع الموقع على الإنترنت مجاناً ليعمل 24 ساعة (Cloudflare Pages)؟</h2>
        <p className="mt-2 text-xs leading-6 text-emerald-200">
          اخترنا لك Cloudflare Pages وليس Vercel المجاني لسبب مهم: خطة Vercel المجانية تمنع قانونياً استخدامها لمواقع الربح والإعلانات، بينما خطة Cloudflare Pages المجانية <strong>تسمح لك بالربح من الإعلانات والرعايات والأفيلييت</strong> بملايين الطلبات شهرياً دون سنت واحد! وقد برمجنا الموقع مسبقاً ليُبنى كملفات ثابتة فائقة السرعة (مجلد <code>out</code>).
        </p>
        <ol className="mt-4 list-decimal space-y-3 pr-5 text-sm leading-8 text-slate-200">
          <li>تأكد أولاً من دمج كود الموقع في الفرع الرئيسي <code>main</code> في مستودعك على GitHub (اضغط الزر الأخضر Merge في طلب الدمج Pull Request الذي جهزناه لك!).</li>
          <li>
            ادخل من متصفحك إلى موقع <strong>dash.cloudflare.com</strong> وسجّل حساباً مجانياً (يمكنك التسجيل بضغطة واحدة بحسابك في Google أو GitHub). لا يطلب الدفع ولا بطاقة بنكية للخطة المجانية.
          </li>
          <li>
            من القائمة الجانبية اختر <strong>Workers &amp; Pages</strong> ← اضغط زر <strong>Create</strong> (أو Create application) ← افتح تبويب <strong>Pages</strong> ← اضغط <strong>Connect to Git</strong> (أو Import an existing Git repository).
          </li>
          <li>
            سيطلب منك ربط حسابك في GitHub: اضغط الموافقة واختر مستودع <strong>sport-news</strong> ثم اضغط <strong>Begin setup</strong>.
          </li>
          <li>
            اضبط إعدادات البناء (Build settings) بهذه القيم بالحرف:
            <br />• <strong>Production branch</strong>: <code>main</code>
            <br />• <strong>Framework preset</strong>: اختر <code>Next.js (Static HTML Export)</code> (أو اتركه None واملأ القيم التالية)
            <br />• <strong>Build command</strong>: <code>npx next build</code> (أو <code>npm run build</code>)
            <br />• <strong>Build output directory</strong>: <code>out</code>
          </li>
          <li>اضغط الزر الكبير <strong>Save and Deploy</strong>. انتظر من دقيقة إلى 3 دقائق لينجح البناء!</li>
          <li>
            سيعطيك Cloudflare رابطاً مجانياً حقيقياً ينتهي بـ <code>.pages.dev</code> مثل <code>https://sport-news-xxxx.pages.dev</code>. هذا هو رابط موقعك الدائم الذي ترسله لجوجل وأصحاب المحلات! (يمكنك تغيير اسم المشروع من إعداداته ليكون أقصر وأسهل للتذكر).
          </li>
          <li>
            (اختياري لكنه مهم للروابط الجميلة): في مشروعك على Cloudflare اضغط <strong>Settings → Environment variables</strong> وأضف متغيراً اسمه <code dir="ltr">NEXT_PUBLIC_SITE_URL</code> وقيمته رابطك الجديد بالحرف مثل <code>https://almudraj.pages.dev</code> (بدون شرطة مائلة في آخره)، ثم في تبويب Deployments اضغط <strong>Retry deployment</strong> ليُعاد بناء المقالات بروابطها الجديدة.
          </li>
        </ol>
      </section>

      <section className="mt-8 rounded-3xl bg-white p-6 text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-8">
        <h2 className="text-xl font-black">7) كيف «تثبّت» موقعك في Google ليظهر في نتائج البحث؟ (Google Search Console)</h2>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          جوجل لا يعرف وجود موقعك الجديد تلقائياً ما لم تسجله أنت عندهم وتخبرهم بخريطة الموقع (Sitemap). هذا مجاني تماماً ويحتاج 10 دقائق!
        </p>
        <ol className="mt-4 list-decimal space-y-3 pr-5 text-sm leading-8 text-slate-700">
          <li>
            افتح موقع <strong>Google Search Console</strong> الرسمي على الرابط <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">search.google.com/search-console</code> وسجّل الدخول بحسابك في Gmail.
          </li>
          <li>
            اضغط القائمة المنسدلة أعلى اليمين/اليسار ثم <strong>إضافة موقع (Add property)</strong>. ستظهر أمامك خانتا «Domain» و«بادئة عنوان URL (URL prefix)»: اختر <strong>«بادئة عنوان URL»</strong> والصق فيها رابط موقعك كاملاً كما يظهر في المتصفح (مثلاً <code>https://sport-news-xxxx.pages.dev</code> — لاحظ وجود <code>https://</code>). وإن اشتريت نطاقك الخاص لاحقاً (مثل <code>almudraj.com</code>) أضف رابطه بنفس الطريقة.
          </li>
          <li>
            اضغط متابعة، وعندما يطلب منك «إثبات الملكية» نزّل قليلاً واختر طريقة <strong>علامة HTML (HTML tag)</strong>. سيعرض لك كوداً يشبه هذا:
            <code dir="ltr" className="mt-2 block rounded bg-slate-100 p-2 text-xs">{"<meta name=\"google-site-verification\" content=\"AbCdEf123456...\" />"}</code>
            انسخ فقط الأحرف والأرقام الموجودة داخل <code>content="..."</code>.
          </li>
          <li>
            أضف هذا الرمز إلى ملف <code>src/config/site.ts</code> في خانة <code>googleSiteVerification</code> على GitHub (أو أرسله لي هنا في الدردشة وأنا أضعه لك — وهذا الرمز آمن لأنه علني في كل موقع ولا يسمّى كلمة سر!). بعدها في إعدادات Cloudflare Pages تأكد أن البناء يقرأ الفرع الذي وضعت فيه الكود. انتظر دقيقتين ليعاد بناء الموقع، ثم عد لصفحة Search Console واضغط زر <strong>«تحقق» (Verify)</strong>.
          </li>
          <li>
            بعد نجاح «التحقق»، ستفتح لوحة Search Console. من القائمة الجانبية اضغط على <strong>«ملفات Sitemap» (Sitemaps)</strong> (تحت قسم الفهرسة / Indexing). في الخانة التي يظهر فيها جزء من رابطك مسبقاً، اكتب فقط:
            <code dir="ltr" className="mt-2 block rounded bg-emerald-50 p-2 font-bold text-emerald-900">sitemap.xml</code>
            واضغط <strong>«إرسال» (Submit)</strong>. ستظهر لك حالة «تمت العملية بنجاح»!
          </li>
          <li>
            <strong>خطوة سرّية لتسريع ظهور أخبارك اليوم الأول:</strong> من أعلى لوحة Search Console انسخ رابط مقالك الأول كاملاً والصقه في شريط «فحص عنوان URL» ثم اضغط <strong>«طلب الفهرسة» (Request Indexing)</strong> وافعل ذلك لأهم 4 أو 5 مقالات لديك. سيظهر معظمها في بحث Google خلال أيام قليلة (قد يستغرق الأمر من أيام إلى 3 أسابيع حسب Google — ليس فورياً!).
          </li>
        </ol>
      </section>

      <section className="mt-8 rounded-3xl bg-white p-6 text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-8">
        <h2 className="text-xl font-black">8) متى وكيف تربح من Google AdSense وكيف تسحب المال في الجزائر؟</h2>
        <div className="mt-3 rounded-2xl bg-amber-50 p-4 text-sm leading-7 text-amber-950">
          <strong>نصيحة ذهبية لك كبداية:</strong> لا تستعجل التقديم على AdSense بعد رفع الموقع بساعات ولا مع 7 مقالات فقط! المواقع الجديدة جداً قليلة المحتوى يرفضها جوجل برسالة «الموقع غير جاهز». امنح موقعك من 3 إلى 6 أسابيع من النشر المنتظم (من 25 إلى 40 مقالاً أصلياً تكتبها بصياغتك) واستعمل هذا الوقت لبيع أول إعلان لمحل رياضي في مدينتك.
        </div>
        <ul className="mt-4 list-disc space-y-3 pr-5 text-sm leading-8 text-slate-700">
          <li>
            <strong>هل يجب شراء نطاق .com خاص؟</strong> لظهور الموقع في بحث Google (Search Console) <strong>لا تحتاج نهائياً لدفع أي دينار</strong> — رابط Cloudflare المجاني يكفي! لكن بالنسبة لـ<strong>Google AdSense</strong>، تظهر المواقع المستضافة على رابط مجاني يتبع لجهة أخرى أقل فرصاً للقبول من المواقع التي تمتلك نطاقاً خاصاً بها مثل <code>almudraj.com</code> (سعره حوالي <strong>11 دولاراً سنوياً</strong> — أي حوالي 2,200 إلى 2,700 دج حسب التحويل — تشتريه من موقع <strong>Cloudflare Registrar</strong> ببطاقة بنكية دولية صالحة للدفع عبر الإنترنت، وتركيبه على موقعك يتم بضغطة واحدة من قسم <strong>Custom domains</strong> في مشروعك داخل Cloudflare).
          </li>
          <li>
            <strong>التقديم على AdSense:</strong> بعد أن يصبح لديك محتوى أصلي جيد ونطاقك (أو رابطك إن أردت تجربة حظك عليه) ادخل إلى <code dir="ltr">adsense.google.com</code> ← أضف الموقع ← انسخ معرّف الناشر <code>ca-pub-xxxxxxxxxxxxxxxx</code> ← ضعه في متغير بيئة Cloudflare Pages باسم <code>NEXT_PUBLIC_ADSENSE_CLIENT</code> (أو في خانة <code>adsenseClientId</code> في <code>site.ts</code>) واضغط في AdSense زر «طلب المراجعة». (سكربت ووسم التحقق ومساحات الإعلانات كلها مبرمجة لتتفعل وحدها فوراً!).
          </li>
          <li>
            <strong>سحب الأرباح في الجزائر (معلومة رسمية من Google):</strong> الجزائر تدعم خيارين في AdSense: <strong>التحويل البنكي الدولي (حوالة برقية Wire Transfer)</strong> أو <strong>الشيك المصرفي</strong> — ولا تدعم Western Union للحسابات الجديدة ولا PayPal Hyperwallet ولا EFT المحلي.
          </li>
          <li>
            <strong>الأفضل في الجزائر هو التحويل البنكي (Wire Transfer):</strong> افتح في بنك جزائري (مثل BDL، BEA، BADR، CPA، BNA...) <strong>حساب عملة صعبة بالدولار أو اليورو (Compte en devises)</strong> وتأكد من الموظف أن هذا الحساب يستقبل تحويلات خارجية عبر رمز <strong>SWIFT</strong>، وأعطك بطاقة RIB. لن تحتاج لإدخال بيانات البنك في AdSense إلا عند وصول أرباحك إلى <strong>10 دولارات</strong> (لتختار طريقة الدفع)، و<strong>100 دولار</strong> هو الحد الأدنى لصرف الدفعة شهرياً بين يومي 21 و26 من الشهر الموالي! قبلها سيطلب منك جوجل تأكيد عنوانك السكني برمز PIN يصلك عبر البريد إلى منزلك وإثبات الهوية بالبطاقة الوطنية — لذلك اكتب اسمك الحقيقي وعنوانك الحقيقي في حساب AdSense منذ البداية ولا تغير بلد الإقامة (البلد الذي تختاره لا يمكن تغييره نهائياً بعدها!).
          </li>
          <li>
            <strong>تحذير خطير (حسابك يُغلق نهائياً إن خالفته):</strong> لا تضغط أبداً على إعلاناتك بنفسك ولا تطلب من أفراد عائلتك أو مشتركي قناتك الضغط على الإعلانات لمساعدتك! يكشف جوجل ذلك خلال أيام ويحظر حسابك مدى الحياة. الربح الحلال الطبيعي هو زيادة القرّاء من Google والقنوات وليس بالنقرات المصطنعة.
          </li>
        </ul>
        <Link href="/" className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-brand-950 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700">
          رجوع للواجهة العامة للموقع <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </section>
    </div>
  );
}
