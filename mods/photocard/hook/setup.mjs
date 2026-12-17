#!/usr/bin/env node
// Adds, removes or reports Photocard's Claude Code hooks, for the installers:
//   node setup.mjs install|uninstall|status [--app-home <dir>]
// Edits ~/.claude/settings.json ($CLAUDE_CONFIG_DIR/settings.json when set): only Photocard's
// own entries change, a backup is kept, and the file is replaced in one step (through a
// symlink to the real file, keeping its permissions). It also leaves <app home>/photocard/
// hook.json naming that settings file, because the panel can't read CLAUDE_CONFIG_DIR.

import { chmod, copyFile, mkdir, readFile, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { HOOK_SCRIPT, hasAnyGoalHook, hookCommand, withGoalHooks, withoutGoalHooks } from "./claude-settings.mjs";

const USAGE = "usage: node setup.mjs install|uninstall|status [--app-home <dir>]";
const RENAME_TRIES = 10;
const RENAME_WAIT_MS = 50;

function option(name) {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : undefined;
}

const command = process.argv[2];
const appHome = option("--app-home") || process.env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");
const configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
const file = join(configDir, "settings.json");
const script = join(appHome, "mods", "photocard", "hook", HOOK_SCRIPT);
const marker = join(appHome, "photocard", "hook.json");

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function fail(message, code = 1) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

async function load() {
  if (!existsSync(file)) return { text: null, settings: {} };
  const text = await readFile(file, "utf8");
  try {
    const settings = JSON.parse(text.replace(/^﻿/, ""));
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("not an object");
    return { text, settings };
  } catch {
    return fail(`Couldn't read ${file}: it isn't valid JSON. It was left unchanged.`);
  }
}

function backupPath(real) {
  const plain = `${real}.photocard-backup`;
  if (!existsSync(plain)) return plain;
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  return `${plain}-${stamp}`;
}

/** Rename, retrying while Windows has the target open (Claude Code or a virus scanner). */
async function replace(temp, target) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(temp, target);
    } catch (error) {
      if (attempt >= RENAME_TRIES) {
        await unlink(temp).catch(() => {});
        throw error;
      }
      await sleep(RENAME_WAIT_MS);
    }
  }
}

async function save(next, hadFile) {
  await mkdir(configDir, { recursive: true });
  // Write the real file behind a symlink (dotfile managers), and keep its permissions.
  const real = hadFile ? await realpath(file) : file;
  const mode = hadFile ? (await stat(real)).mode : null;
  let backup = null;
  if (hadFile) {
    backup = backupPath(real);
    await copyFile(real, backup);
  }
  const temp = `${real}.photocard-tmp`;
  await writeFile(temp, `${JSON.stringify(next, null, 2)}\n`);
  if (mode !== null) await chmod(temp, mode & 0o7777).catch(() => {});
  await replace(temp, real);
  return backup;
}

async function writeMarker() {
  await mkdir(join(appHome, "photocard"), { recursive: true });
  await writeFile(marker, `${JSON.stringify({ settings: file })}\n`);
}

function update(settings) {
  try {
    return command === "install" ? withGoalHooks(settings, hookCommand(script)) : withoutGoalHooks(settings);
  } catch (error) {
    return fail(`Couldn't change ${file}: ${error.message}. It was left unchanged.`);
  }
}

async function main() {
  if (!["install", "uninstall", "status"].includes(command)) fail(USAGE, 2);
  const { text, settings } = await load();
  if (command === "status") {
    process.stdout.write(hasAnyGoalHook(settings) ? "connected\n" : "not connected\n");
    return;
  }
  const next = update(settings);
  if (next !== settings) {
    const backup = await save(next, text !== null);
    const kept = backup ? ` (previous file kept as ${backup})` : "";
    process.stdout.write(command === "install"
      ? `Added Photocard's task hook to ${file}${kept}.\n`
      : `Removed Photocard's task hook from ${file}${kept}.\n`);
  } else {
    process.stdout.write(command === "install"
      ? "Photocard's Claude Code hook is already in place.\n"
      : "No Photocard hooks to remove.\n");
  }
  if (command === "install") await writeMarker();
  else await unlink(marker).catch(() => {});
}

main().catch((error) => fail(`Photocard setup failed: ${error?.message ?? error}`));
