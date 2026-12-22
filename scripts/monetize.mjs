#!/usr/bin/env node
/**
 * أداة إدارة الإعلانات والرعايات المدفوعة لقناة @SportNews2300 — بسيطة تعمل بالسطر الواحد (أو تعدّل JSON مباشرة).
 *
 * أمثلة الاستعمال:
 *   # 1) إضافة مسودة إعلان متفق عليه (لا تُنشر تلقائياً لأن approved=false):
 *   node scripts/monetize.mjs add --id=shop-1 --advertiser="رياضي ديزاد" --text="عروض خاصة على أحذية كرة القدم وطقم المولودية والشبيبة بأسعار تنافسية!" --url="https://example-dz.com" --button="شوف العروض" --at="2026-12-25 20:30" --price=1500
 *
 *   # 2) بعد استلام المبلغ من المعلن فعلاً — اعتمد الإعلان لينشر في موعده تلقائياً عبر محرك النبضات:
 *   node scripts/monetize.mjs approve shop-1
 *
 *   # 3) متابعة إعلاناتك وأسعارك (مجموع الأسعار الداخلية للمتابعة لا يظهر أبداً في رسالة المعلن!):
 *   node scripts/monetize.mjs list
 *   node scripts/monetize.mjs unapprove shop-1
 *   node scripts/monetize.mjs remove shop-1
 *
 *   # 4) حاسبة تسعير استرشادية بالدينار حسب متوسط مشاهدات منشوراتك الفعلية خلال 24 ساعة:
 *   node scripts/monetize.mjs price --views=250
 *
 * للاختبارات وملفات خارج المسار الافتراضي: مرّر متغير البيئة ADS_FILE.
 */

import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  DEFAULT_ADS_FILE,
  addSponsoredAdDraft,
  setSponsoredAdApproved,
  removeSponsoredAdDraft,
  loadSponsoredAds,
  validateSponsoredAd,
  computeAdRateCard,
  createStarSubscriptionLink,
} from "./lib/monetization.mjs";

export function parseCli(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--") && a.includes("=")) {
      const idx = a.indexOf("=");
      out[a.slice(2, idx)] = a.slice(idx + 1);
    } else if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        out[key] = next;
        i++;
      } else {
        out[key] = true;
      }
    } else {
      out._.push(a);
    }
  }
  return out;
}

function formatAlgiersDisplay(isoStr) {
  const ms = Date.parse(String(isoStr || ""));
  if (!Number.isFinite(ms)) return "بدون موعد محدد (نشر يدوي فقط)";
  try {
    return new Intl.DateTimeFormat("ar-DZ", {
      timeZone: "Africa/Algiers",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

export async function runMonetizeCli(argv = process.argv.slice(2), deps = {}) {
  const args = parseCli(argv);
  const cmd = String(args._[0] || "help").trim();
  const idArg = String(args.id || args._[1] || "").trim();
  const filePath = path.resolve(deps.filePath || process.env.ADS_FILE || DEFAULT_ADS_FILE);

  if (cmd === "help" || args.help) {
    console.log([
      "أداة إدارة إعلانات وقناة الربح من الرعايات (@SportNews2300):",
      "  add --id=... --text=\"...\" [--advertiser=\"...\"] [--url=\"https://...\"] [--button=\"...\"] [--at=\"2026-12-25 20:30\"] [--price=1500]",
      "       تضيف إعلاناً كمسودة (approved:false) — لا يُنشر حتى تأمر باعتماده.",
      "  approve <id>   بعد استلام المبلغ فعلاً: يعتمد الإعلان ليُنشر في موعده تلقائياً.",
      "  unapprove <id> يوقف جدولة الإعلان ويعيده إلى مسودة قبل نشره.",
      "  remove <id>    يحذف الإعلان من ملف الجدولة نهائياً (قبل نشره).",
      "  list           يعرض قائمة الإعلانات ومواعيدها بتوقيت الجزائر وحالتها.",
      "  price --views=<متوسط مشاهدات 24 ساعة>   حاسبة تسعير استرشادية بالدينار الجزائري.",
      "  star-link --chat=<قناة خاصة فرعية> --stars=<1..10000> [--name=...] [--dry-run]",
      "       ينشئ رابط اشتراك شهري بالنجوم (30 يوماً) لقناة خاصة فرعية أنشأتها — تيليجرام يدير التجديد وإزالة من لم يدفع بلا خادم! لا يُقبل على @SportNews2300.",
    ].join("\n"));
    return { ok: true, cmd: "help" };
  }

  if (cmd === "add") {
    const entry = addSponsoredAdDraft(filePath, {
      id: idArg,
      text: args.text,
      advertiser: args.advertiser,
      url: args.url,
      buttonText: args.button || args["button-text"],
      at: args.at || args.publishAt,
      priceDzd: args.price !== undefined ? Number(args.price) : undefined,
      approved: args.approved === true,
    });
    console.log(`✅ أُضيف الإعلان «${entry.id}» بنجاح (${entry.approved ? "معتمد" : "مسودة غير معتمدة — لا يُرسل الآن"}).`);
    if (entry.publishAt) console.log(`   موعده المقرر: ${formatAlgiersDisplay(entry.publishAt)} بتوقيت الجزائر.`);
    if (entry.priceDzd !== undefined) console.log(`   قيمة الصفقة المسجلة (تظهر لك وحدك ولا تظهر في منشور المعلن): ${entry.priceDzd} دج.`);
    console.log("   الخطوة التالية بعد استلام المال من المعلن فعلياً: راجع النص ثم نفّذ أمر approve لإظهاره للمشتركين.");
    return { ok: true, cmd: "add", entry };
  }

  if (cmd === "approve" || cmd === "unapprove") {
    const isApprove = cmd === "approve";
    const entry = setSponsoredAdApproved(filePath, idArg, isApprove);
    console.log(`${isApprove ? "✅ تم اعتماد" : "✅ تم إلغاء اعتماد (إعادته لمسودة)"} الإعلان «${entry.id}».`);
    if (isApprove && entry.publishAt) {
      console.log("   سيُنشر تلقائياً في أول جولة أخبار (كل 10 دقائق) بعد الساعة الموضحة أعلاه في نفس اليوم الجزائري وبين 09:00 و23:00 بتوقيت الجزائر (بحد أقصى إعلان ممول واحد في اليوم).");
    }
    return { ok: true, cmd, entry };
  }

  if (cmd === "remove") {
    const removed = removeSponsoredAdDraft(filePath, idArg);
    console.log(`✅ حُذف الإعلان «${removed.id}» من ملف الجدولة.`);
    return { ok: true, cmd: "remove", removed };
  }

  if (cmd === "list") {
    const list = loadSponsoredAds(filePath);
    if (!list.length) {
      console.log("قائمة الإعلانات المدفوعة فارغة حالياً — لا يوجد أي إعلان سيتم نشره (وأرباحك تبدأ حين تتعاقد على أول راعٍ).");
      return { ok: true, cmd: "list", count: 0 };
    }
    console.log(`إجمالي الإعلانات في الملف: ${list.length}`);
    let priceSum = 0;
    for (const ad of list) {
      const v = validateSponsoredAd(ad);
      const stateLabel = ad.approved === true ? (v.ok ? "معتمد للنشر" : `معتمد لكنه يحتاج تصحيحاً: ${v.label}`) : "مسودة (لن يُرسل تلقائياً)";
      const price = Number(ad.priceDzd || 0);
      if (ad.approved === true && Number.isFinite(price)) priceSum += price;
      console.log(`- [${ad.id}] الحالة: ${stateLabel} | الموعد: ${formatAlgiersDisplay(ad.publishAt)}${price ? ` | القيمة المسجلة: ${price} دج` : ""}`);
      console.log(`   النص: ${String(ad.text || "").slice(0, 90)}${String(ad.text || "").length > 90 ? "..." : ""}`);
    }
    console.log(`مجموع القيم المسجلة للإعلانات المعتمدة (سجل خاص بك، لا يظهر للمتابعين): ${priceSum} دج.`);
    return { ok: true, cmd: "list", count: list.length, priceSum };
  }

  if (cmd === "star-link") {
    const isDry = Boolean(args["dry-run"] || args.dryRun);
    const res = await createStarSubscriptionLink(
      { chatId: args.chat || idArg, priceStars: args.stars, name: args.name },
      { dryRun: isDry, apiFn: deps.apiFn }
    );
    if (!res.ok) {
      console.error(`❌ لم يُنشأ رابط الاشتراك: ${res.error}`);
      if (res.hint) console.error(`💡 ${res.hint}`);
      return { ok: false, cmd: "star-link", error: res.error };
    }
    if (res.dryRun) {
      console.log(`🧪 معاينة جافة (لم يُنشأ أي رابط ولم تُرسل شبكة): ستُرسل createChatSubscriptionInviteLink إلى القناة ${res.payload.chat_id} باشتراك ${res.payload.subscription_price} نجمة كل 30 يوماً.`);
      return { ok: true, cmd: "star-link", dryRun: true, payload: res.payload };
    }
    console.log(`✅ تم إنشاء رابط الاشتراك الشهري بالنجوم لقناة ${res.chatId} بنجاح!`);
    console.log(`🔗 الرابط المدفوع: ${res.inviteLink}`);
    console.log(`💎 السعر: ${res.subscriptionPriceStars} نجمة (Star) كل 30 يوماً (يتجدد تلقائياً).`);
    console.log("معلومات مهمة:");
    console.log("  1) تيليجرام هو من يحصّل النجوم شهرياً ويضيف المشترك تلقائياً ويزيله إذا توقف عن الدفع — لا يحتاج موقعك أو جهازك إلى تشغيل خادم.");
    console.log("  2) تذكّر ألا تنشر الرابط العادي المجاني لهذه القناة الخاصة في مكان عام، وإلا دخل أحدهم مجاناً متجاوزاً الرابط المدفوع!");
    console.log("  3) تُضاف النجوم إلى رصيد القناة ويمكن استخدامها في إعلانات ترويج القناة داخل تيليجرام أو سحبها عبر Fragment (حسب توفر البرنامج في بلدك وشروط المكافآت).");
    return { ok: true, cmd: "star-link", inviteLink: res.inviteLink };
  }

  if (cmd === "price") {
    const rate = computeAdRateCard({ views24h: args.views, members: args.members });
    console.log(`حاسبة سعر المنشور الإعلاني (استرشادية قابلة للتفاوض، وليست رقماً مضموناً):`);
    console.log(`- أساس الحساب: متوسط مشاهدة يقدّر بـ ${rate.viewsBasis} خلال 24 ساعة ${rate.estimatedFromMembers ? "(مُقدّر بحذر من عدد المشتركين)" : "(من متوسط المشاهدات الفعلية 👁)"}.`);
    console.log(`- الباقة المناسبة: ${rate.labelAr}`);
    console.log(`- السعر المقترح للمنشور الواحد: نحو ${rate.suggestedDzd} دج (نطاق تفاوض معقول: ${rate.minDzd} – ${rate.maxDzd} دج).`);
    console.log(`- عرض باقة 3 منشورات خلال 7 أيام للمعلن بخصم ودّي: نحو ${rate.threePostsPackageDzd} دج.`);
    console.log(`- مثال حسابي محض إن نشرت 4 إعلانات مدفوعة فعلاً في الشهر بالسعر المقترح (وليس وعداً بالدخل): ~${rate.mathOnlyMonthlyExample4AdsDzd} دج/شهر.`);
    console.log("تذكير مهم: قِس متوسط المشاهدات من رقم 👁 أسفل آخر 10 منشورات لك فعلاً، وحدّث السعر صعوداً كلما كبرت مشاهدات قناتك.");
    return { ok: true, cmd: "price", rate };
  }

  console.error(`أمر غير معروف: «${cmd}». اكتب help لرؤية الأوامر المتاحة.`);
  return { ok: false, cmd };
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  runMonetizeCli(process.argv.slice(2)).then(
    (res) => { if (res && res.ok === false) process.exitCode = 1; },
    (err) => {
      console.error(`❌ خطأ: ${String(err?.message || err)}`);
      process.exitCode = 1;
    }
  );
}
