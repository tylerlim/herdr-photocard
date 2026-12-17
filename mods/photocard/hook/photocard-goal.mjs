#!/usr/bin/env node
// Claude Code hook for Photocard's Session goal card. It keeps
// <app home>/photocard/goals/<session>.json in step with the session's task list
// (PostToolUse on TaskCreate, TaskUpdate and TodoWrite) and its sub-agents (SubagentStart,
// SubagentStop), and deletes it at SessionEnd.
// Silent on purpose: it never prints and always exits 0, so it can't change the session.

import { mkdir, readFile, readdir, rename, rmdir, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SUBAGENT_EVENTS, TASK_TOOLS, applySubagentEvent, applyTaskEvent, emptyGoal, validSessionId } from "./goal-state.mjs";

const MAX_INPUT = 1_000_000;
const KEEP_MS = 7 * 24 * 3600e3;
const LOCK_WAIT_MS = 3000;
const LOCK_STALE_MS = 10_000;
const RETRY_MS = 20;

// This file lives at <app home>/mods/photocard/hook/; HERDR_APP_HOME overrides that.
const appHome = process.env.HERDR_APP_HOME || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const goalsDir = join(appHome, "photocard", "goals");

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function readInput() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_INPUT) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readGoal(file) {
  try {
    const goal = JSON.parse(await readFile(file, "utf8"));
    return goal && Array.isArray(goal.tasks) ? goal : null;
  } catch {
    return null;
  }
}

/** Claude may update several tasks at once: one writer per session file at a time. */
async function withLock(lock, work) {
  const started = Date.now();
  for (;;) {
    try {
      await mkdir(lock);
      break;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      const age = await stat(lock).then((s) => Date.now() - s.mtimeMs, () => 0);
      if (age > LOCK_STALE_MS) await breakLock(lock);
      else if (Date.now() - started > LOCK_WAIT_MS) return work(); // best effort rather than drop it
      else await sleep(RETRY_MS);
    }
  }
  try {
    return await work();
  } finally {
    await rmdir(lock).catch(() => {});
  }
}

/** A crashed writer's lock: rename it aside first, so only one waiter removes it. */
async function breakLock(lock) {
  const aside = `${lock}.${process.pid}.stale`;
  try {
    await rename(lock, aside);
  } catch {
    return; // another waiter got there first
  }
  await rmdir(aside).catch(() => {});
}

/** Write beside, then rename over: the panel never reads half a file. Retries while it's open. */
async function writeAtomic(file, text) {
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, text);
  for (let attempt = 0; ; attempt++) {
    try {
      return await rename(temp, file);
    } catch (error) {
      if (attempt >= 10) {
        await unlink(temp).catch(() => {});
        throw error;
      }
      await sleep(RETRY_MS);
    }
  }
}

async function prune() {
  const now = Date.now();
  for (const name of await readdir(goalsDir)) {
    const path = join(goalsDir, name);
    if (name.endsWith(".json") || name.endsWith(".tmp")) {
      const info = await stat(path).catch(() => null);
      if (info?.isFile() && now - info.mtimeMs > KEEP_MS) await unlink(path).catch(() => {});
    } else if (name.endsWith(".lock") || name.endsWith(".stale")) {
      const info = await stat(path).catch(() => null);
      if (info?.isDirectory() && now - info.mtimeMs > LOCK_STALE_MS * 6) await rmdir(path).catch(() => {});
    }
  }
}

async function main() {
  const text = await readInput();
  if (!text) return;
  const event = JSON.parse(text);
  if (!validSessionId(event?.session_id)) return;
  const file = join(goalsDir, `${event.session_id}.json`);
  if (event.hook_event_name === "SessionEnd") return unlink(file);
  const subagent = SUBAGENT_EVENTS.includes(event.hook_event_name);
  if (!subagent && !TASK_TOOLS.includes(event.tool_name)) return;
  await mkdir(goalsDir, { recursive: true });
  await withLock(`${file}.lock`, async () => {
    const current = (await readGoal(file)) ?? emptyGoal(event.session_id, event.cwd);
    const apply = subagent ? applySubagentEvent : applyTaskEvent;
    const next = apply(current, event, Date.now());
    if (next !== current) await writeAtomic(file, JSON.stringify(next));
  });
  if (event.tool_name !== "TaskUpdate" && event.hook_event_name !== "SubagentStop") await prune();
}

main().catch(() => {}).finally(() => process.exit(0));
