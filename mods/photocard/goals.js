// Goal files written by the Claude Code hook (hook/photocard-goal.mjs), and whether that hook
// is connected. The mod only reads here; the installer edits Claude Code's settings.

import * as fs from "fs/promises";
import { appHome, home } from "herdr";
import { GOAL_FOLDER, hookConnected, parseGoal } from "./session.js";

export function goalDir() {
  return `${appHome()}/${GOAL_FOLDER}`;
}

/** The folder must exist before it can be watched. */
export async function ensureGoalDir() {
  if (!(await fs.exists(goalDir()))) await fs.mkdir(goalDir(), { recursive: true });
}

/** Every readable goal file. A file being replaced right now is skipped; the next change re-reads it. */
export async function loadGoals() {
  let names;
  try {
    names = await fs.readdir(goalDir());
  } catch {
    return [];
  }
  const goals = [];
  for (const name of names.filter((n) => n.endsWith(".json"))) {
    try {
      const goal = parseGoal(await fs.readFile(`${goalDir()}/${name}`, "utf8"));
      if (goal) goals.push(goal);
    } catch {
      // Gone or half-written: ignore.
    }
  }
  return goals;
}

/**
 * Whether Claude Code's settings run Photocard's hook. The setup script leaves
 * photocard/hook.json naming the settings file (it may be under CLAUDE_CONFIG_DIR, which a
 * mod can't read); without it, the default ~/.claude/settings.json is checked.
 */
export async function readHookState() {
  let file = `${home()}/.claude/settings.json`;
  try {
    const marker = JSON.parse(await fs.readFile(`${appHome()}/photocard/hook.json`, "utf8"));
    if (typeof marker?.settings === "string") file = marker.settings;
  } catch {
    // No marker: the default place.
  }
  try {
    return hookConnected(await fs.readFile(file, "utf8"));
  } catch {
    return false;
  }
}
