#!/usr/bin/env node
/**
 * حارس «محرّك نبضات واحد فقط في كل لحظة» لـ telegram-heartbeat.yml.
 *
 * كيف يعمل؟
 * - إذا وُجدت جولة أخرى غير مكتملة لنفس هذا الـworkflow:
 *   • ننتظر فترة سماح قصيرة (حتى ~30 ثانية على الأكثر) لأن «الوصلة السابقة» قد تكون في الثواني الأخيرة من تسليمها الشعلة
 *     وهي تُغلق نفسها بنجاح بعد أن طلبت إنشاءنا.
 *   • إذا استمرت الجولة الأخرى بعد فترة السماح (أي أنها حلقة نبضات فعلية تعمل ساعاتها المعتادة):
 *     نكتب skip=true لكي تنهي الجولة الجديدة الزائدة نفسها بـsuccess خلال ثوانٍ دون نشر ودون تسليم شعلة أخرى.
 * - إذا لم يوجد غيرنا بعد فترة السماح: skip=false (نحن المحرّك الرسمي الوحيد الآن).
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function hasActiveOtherRun(runs, currentRunId) {
  const selfId = String(currentRunId || "");
  return (Array.isArray(runs) ? runs : []).some(
    (r) => r && String(r.id) !== selfId && String(r.status || "") !== "completed"
  );
}

function writeSkip(value) {
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `skip=${value ? "true" : "false"}\n`, "utf8");
  }
}

async function fetchRuns() {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!repo || !token) throw new Error("GITHUB_REPOSITORY أو GH_TOKEN غير متوفر");
  const workflow = process.env.HEARTBEAT_WORKFLOW || "telegram-heartbeat.yml";
  const url = `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/runs?per_page=20`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "sport-news-heartbeat-guard",
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`GitHub runs API HTTP ${res.status}`);
  const data = await res.json();
  return Array.isArray(data.workflow_runs) ? data.workflow_runs : [];
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runHeartbeatGuard(options = {}) {
  const currentRunId = options.runId ?? process.env.GITHUB_RUN_ID ?? "";
  const maxChecks = options.maxChecks ?? 6;
  const sleepMs = options.sleepMs ?? 5000;
  const fetchImpl = options.fetchRuns || fetchRuns;

  for (let attempt = 1; attempt <= maxChecks; attempt++) {
    let runs;
    try {
      runs = await fetchImpl();
    } catch (err) {
      console.log(`تعذّر الاستعلام من واجهة GitHub مؤقتاً (محاولة ${attempt}/${maxChecks}): ${err.message}`);
      if (attempt < maxChecks) await sleep(sleepMs);
      continue;
    }

    if (!hasActiveOtherRun(runs, currentRunId)) {
      console.log("لا توجد وصلة نبضات أخرى نشطة الآن — هذه الوصلة هي المحرّك الرسمي.");
      writeSkip(false);
      return false;
    }

    if (attempt < maxChecks) {
      console.log(
        `يوجد وصلة أخرى لم تكتمل بعد (فحص ${attempt}/${maxChecks}) — ننتظر ${sleepMs / 1000} ثوانٍ لتنتهي إن كانت وصلة سابقة تُغلق نفسها...`
      );
      await sleep(sleepMs);
    }
  }

  console.log("تم التأكد أن هناك محرّك نبضات آخر نشط يعمل بالفعل — ستخرج هذه الوصلة الزائدة بهدوء دون أي نشر أو تسليم شعلة.");
  writeSkip(true);
  return true;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  runHeartbeatGuard().catch((err) => {
    // حتى في خطأ غير متوقع، لا نوقف المحرّك تلقائياً
    console.log(`::warning::تنبيه داخل حارس التكرار: ${String(err.message || err).slice(0, 200)}`);
    writeSkip(false);
    process.exit(0);
  });
}
