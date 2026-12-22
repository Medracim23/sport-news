#!/usr/bin/env node
/**
 * مزامنة ذاكرة منع التكرار (.cache/telegram-state.json) عبر فرع git معزول اسمه «bot-state»
 * لا يحوي أي ملفات موقع ولا يمسّ فرع main أبداً، ولا يُفعّل أي workflow آخر.
 *
 * لماذا؟
 * - ذاكرة GitHub Actions cache وحدها تتغير أولويتها بحسب أحدث run، لكن الحاجة هنا أن تتشارك النبضات التلقائية المستمرة
 *   والتشغيل اليدوي (workflow_dispatch) سجلّاً واحداً متواصلاً لما نُشر (sentNews, lineups, matchEvents, quotes).
 * - نعمل بالدمج (mergeStates) وليس الاستبدال حتى لا تضيع أي معرّف نُشر من أي مسار.
 *
 * الاستخدام:
 *   node scripts/sync-bot-state.mjs pull <stateFile>   # يدمج فرع bot-state داخل stateFile المحلي
 *   node scripts/sync-bot-state.mjs push <stateFile>   # يجلب أحدث bot-state، يدمجه مع المحلي، ويرفع الناتج إلى bot-state
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { loadState, mergeStates, pruneState, saveState } from "./telegram-autopost.mjs";

const BOT_BRANCH = "bot-state";
const STATE_NAME_IN_BRANCH = "telegram-state.json";

function git(args, options = {}) {
  const { timeout = 20000, extraEnv = {}, cwd = process.cwd() } = options;
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    timeout,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...extraEnv },
  }).trim();
}

function readRemoteState() {
  try {
    git(["fetch", "--quiet", "--depth=1", "origin", `refs/heads/${BOT_BRANCH}`], { timeout: 20000 });
    const raw = git(["show", `FETCH_HEAD:${STATE_NAME_IN_BRANCH}`], { timeout: 10000 });
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    // الفرع غير موجود بعد (أول تشغيل) أو تعذّر جلبه مؤقتاً — لا نوقف النشر أبداً بسبب ذلك
    return null;
  }
}

export function pullBotState(targetFile) {
  const local = loadState(targetFile);
  const remote = readRemoteState();
  const merged = remote ? mergeStates(local, remote) : local;
  pruneState(merged, Date.now());
  saveState(targetFile, merged);
  console.log(
    `ذاكرة البوت بعد دمج bot-state: أخبار محفوظة=${Object.keys(merged.sentNews).length} • عناوين=${merged.sentNewsTitles.length} • تشكيلات=${Object.keys(merged.lineups).length} • مباريات متابَعة=${Object.keys(merged.matchEvents).length}`
  );
  return merged;
}

export function pushBotState(targetFile) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bot-state-idx-"));
  try {
    const local = loadState(targetFile);
    const remote = readRemoteState();
    const merged = remote ? mergeStates(local, remote) : local;
    pruneState(merged, Date.now());
    saveState(targetFile, merged);

    const blob = git(["hash-object", "-w", path.resolve(targetFile)], { timeout: 10000 });
    const idxFile = path.join(tmpDir, "index");
    const env = {
      GIT_INDEX_FILE: idxFile,
      GIT_AUTHOR_NAME: "github-actions[bot]",
      GIT_AUTHOR_EMAIL: "github-actions[bot]@users.noreply.github.com",
      GIT_COMMITTER_NAME: "github-actions[bot]",
      GIT_COMMITTER_EMAIL: "github-actions[bot]@users.noreply.github.com",
    };
    git(["read-tree", "--empty"], { extraEnv: env, timeout: 10000 });
    git(
      ["update-index", "--add", "--cacheinfo", "100644", blob, STATE_NAME_IN_BRANCH],
      { extraEnv: env, timeout: 10000 }
    );
    const tree = git(["write-tree"], { extraEnv: env, timeout: 10000 });
    const commit = git(
      ["commit-tree", tree, "-m", `chore: update telegram bot memory [skip ci]`],
      { extraEnv: env, timeout: 10000 }
    );

    // ندفع فقط إلى refs/heads/bot-state (فرع معزول بلا workflows) — لا نلمس main ولا ملفات الموقع
    git(["push", "--force", "origin", `${commit}:refs/heads/${BOT_BRANCH}`], { timeout: 25000 });
    console.log(`تم حفظ ذاكرة البوت المحدّثة في فرع ${BOT_BRANCH} بنجاح.`);
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const [cmd, targetFile] = process.argv.slice(2);
  const stateFile = targetFile || path.resolve(process.cwd(), ".cache", "telegram-state.json");
  fs.mkdirSync(path.dirname(path.resolve(stateFile)), { recursive: true });

  if (cmd === "pull") {
    try {
      pullBotState(stateFile);
    } catch (err) {
      console.log(`::warning::تعذّر سحب فرع الذاكرة المساعد (لا مشكلة — تُستخدم ذاكرة الكاش المحلية): ${String(err.message || err).slice(0, 200)}`);
    }
    process.exit(0);
  } else if (cmd === "push") {
    try {
      pushBotState(stateFile);
    } catch (err) {
      console.log(`::warning::تعذّر تحديث فرع الذاكرة المساعد (لا يوقف النشر — نحفظ أيضاً في actions cache): ${String(err.message || err).slice(0, 200)}`);
    }
    process.exit(0);
  } else {
    console.error("الاستخدام: node scripts/sync-bot-state.mjs <pull|push> [stateFile]");
    process.exit(2);
  }
}
