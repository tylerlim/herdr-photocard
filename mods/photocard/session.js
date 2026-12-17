// The Session goal card's data, pure: which agent you're looking at, its goal file, the
// progress, labels, and the card's height. No Herdr imports, so it's tested anywhere.

export const GOAL_FOLDER = "photocard/goals";
export const GOAL_MAX_AGE_MS = 24 * 3600e3;
export const DONE_KEEP_MS = 30 * 60e3; // a finished list stays this long, then a new session starts clean
export const HOOK_SCRIPT = "photocard-goal.mjs";
export const MAX_ROWS = 4;
export const SUBAGENT_ROWS = 2;
export const SUBAGENT_DONE_KEEP_MS = 10 * 60e3; // a finished sub-agent stays listed this long
export const SUBAGENT_STALE_MS = 2 * 3600e3; // a sub-agent that never reported back is dropped after this
const POINTS_PER_TASK = 50;
const STATUSES = new Set(["pending", "in_progress", "completed"]);
const SUBAGENT_STATUSES = new Set(["running", "done"]);
const LABELS = { working: "Working", blocked: "Needs you", done: "Done", idle: "Idle" };
// Herdr's program keys for agents that don't report an app name themselves.
const PROGRAM_KINDS = { claude: "claude-code" };
const GENERIC_PROGRAMS = new Set(["agent", "program", "shell"]);
// Spinners and status marks agents put in front of their terminal titles.
const TITLE_MARKS = /^[\s⠀-⣿✳✶✻✽✢*·●○◐◓◑◒⏺•✓✔✗✘⚡]+/u;

/** Row heights in px, shared with the view so the reserved height is exact. */
export const GOAL_ROWS = Object.freeze({ pad: 12, gap: 8, header: 18, chip: 22, title: 18, hint: 34, task: 20, taskGap: 4, more: 16, footer: 30, cheer: 16, subHead: 16 });

// ---------------------------------------------------------------- picking

/** The focused agent, else the agent in the focused pane, else the one that changed last. */
export function pickAgent(agents, focus) {
  if (!Array.isArray(agents) || !agents.length) return null;
  return agents.find((a) => a.focused)
    ?? (focus?.pane ? agents.find((a) => a.pane === focus.pane) : undefined)
    ?? agents.reduce((best, a) => (a.seq > best.seq ? a : best));
}

/** Which agent this is ("claude-code", "codex", …), or null when Herdr doesn't know. */
export function agentKind(agent) {
  if (agent?.app) return agent.app;
  const key = agent?.program?.key;
  if (!key || GENERIC_PROGRAMS.has(key)) return null;
  return PROGRAM_KINDS[key] ?? key;
}

/** A folder path in one spelling: forward slashes, no trailing slash, case-folded on Windows. */
export function normPath(path, windows = true) {
  if (typeof path !== "string" || !path) return null;
  let p = path.replace(/\\/g, "/");
  if (windows) p = p.replace(/^\/([a-zA-Z])(?=\/|$)/, "$1:");
  p = p.replace(/\/+$/, "") || "/";
  return windows ? p.toLowerCase() : p;
}

/** A goal file's contents, or null when it isn't one. */
export function parseGoal(text) {
  let goal;
  try {
    goal = JSON.parse(text);
  } catch {
    return null;
  }
  if (!goal || goal.version !== 1 || !Array.isArray(goal.tasks)) return null;
  const tasks = goal.tasks
    .filter((t) => t && typeof t.text === "string" && t.text.trim())
    .map((t, i) => ({
      id: String(t.id ?? i + 1),
      text: t.text.trim(),
      active: typeof t.active === "string" && t.active.trim() ? t.active.trim() : null,
      status: STATUSES.has(t.status) ? t.status : "pending",
    }));
  return {
    session: String(goal.session ?? ""), cwd: goal.cwd ?? null, root: goal.root ?? null,
    app: goal.app ?? null, updated: Number(goal.updated) || 0, tasks, subagents: parseSubagents(goal.subagents),
  };
}

function parseSubagents(list) {
  if (!Array.isArray(list)) return [];
  const time = (value) => (Number.isFinite(value) ? value : null);
  return list
    .filter((a) => a && typeof a.id === "string" && a.id && SUBAGENT_STATUSES.has(a.status))
    .map((a) => ({
      id: a.id, type: typeof a.type === "string" ? a.type : null, status: a.status,
      started: time(a.started), ended: time(a.ended),
    }));
}

/**
 * The newest fresh goal for an agent `{ cwd, kind }`: written from the pane's folder (where the
 * session started or is now), by the same kind of agent when both are known. A list with every
 * task done stops showing after DONE_KEEP_MS, so the next session in that folder starts clean.
 */
export function pickGoal(goals, { cwd, kind = null }, now, windows = true) {
  const base = normPath(cwd, windows);
  if (!base) return null;
  const here = (g) => normPath(g.root, windows) === base || normPath(g.cwd, windows) === base;
  const sameKind = (g) => !kind || !g.app || g.app === kind;
  const fresh = (g) => {
    const age = now - g.updated;
    const finished = g.tasks.length > 0 && g.tasks.every((t) => t.status === "completed");
    return age <= (finished ? DONE_KEEP_MS : GOAL_MAX_AGE_MS);
  };
  return goals
    .filter((g) => here(g) && sameKind(g) && fresh(g))
    .reduce((best, g) => (!best || g.updated > best.updated ? g : best), null);
}

// ---------------------------------------------------------------- progress

export function summarize(tasks) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "completed").length;
  return {
    total,
    done,
    percent: total ? Math.round((done / total) * 100) : 0,
    active: tasks.find((t) => t.status === "in_progress") ?? null,
  };
}

/** At most `max` tasks around the one in progress (else the first unfinished), and how many are hidden. */
export function visibleTasks(tasks, max = MAX_ROWS) {
  if (tasks.length <= max) return { rows: tasks, more: 0 };
  let anchor = tasks.findIndex((t) => t.status === "in_progress");
  if (anchor < 0) anchor = tasks.findIndex((t) => t.status !== "completed");
  if (anchor < 0) anchor = tasks.length - 1;
  const start = Math.min(Math.max(anchor - 1, 0), tasks.length - max);
  return { rows: tasks.slice(start, start + max), more: tasks.length - max };
}

/**
 * The sub-agents worth showing: running ones (newest first), then ones that finished in the last
 * SUBAGENT_DONE_KEEP_MS. Rows are ready to draw; `running` counts every running one.
 */
export function visibleSubagents(subagents, now, max = SUBAGENT_ROWS) {
  const list = Array.isArray(subagents) ? subagents : [];
  const running = list
    .filter((a) => a.status === "running" && a.started !== null && now - a.started <= SUBAGENT_STALE_MS)
    .sort((a, b) => b.started - a.started);
  const done = list
    .filter((a) => a.status === "done" && a.ended !== null && now - a.ended <= SUBAGENT_DONE_KEEP_MS)
    .sort((a, b) => b.ended - a.ended);
  const shown = [...running, ...done];
  const rows = shown.slice(0, max).map((a) => ({
    id: a.id, name: subagentName(a.type), running: a.status === "running",
    time: a.status === "running" ? elapsedLabel(a.started, now) : "Done",
  }));
  return { rows, more: shown.length - rows.length, running: running.length };
}

export function cheerPoints(summary) {
  return summary.done * POINTS_PER_TASK;
}

/**
 * A card list you can fold away or open with its "+N more" row. Shut, it's `shut` (a window of
 * `all`); open, every row of `all` in a box at most `openMax` rows high that scrolls. `toggle`
 * says whether the "+N more" / "Show less" row shows, and `slots` how many rows of height to
 * reserve. Other fields of `shut` (like a running count) are kept.
 */
export function listLayout({ all, shut, open = false, folded = false, openMax = Infinity }) {
  if (folded) return { ...shut, rows: [], more: 0, open: false, toggle: false, slots: 0, folded: true };
  if (shut.more <= 0) return { ...shut, more: 0, open: false, toggle: false, slots: shut.rows.length, folded: false };
  if (!open) return { ...shut, open: false, toggle: true, slots: shut.rows.length, folded: false };
  return { ...shut, rows: all, more: 0, open: true, toggle: true, slots: Math.min(all.length, openMax), folded: false };
}

// ---------------------------------------------------------------- labels

export function cleanTitle(title) {
  return typeof title === "string" ? title.replace(TITLE_MARKS, "").trim() : "";
}

/** Your name for the pane, else the terminal's title, else the program's name. */
export function sessionTitle(agent) {
  return agent.pane_name || cleanTitle(agent.title) || agent.program?.name || "Agent";
}

export function statusLabel(status) {
  return LABELS[status] ?? LABELS.idle;
}

/** "now", "12m", "3h" or "2d" since `since`; "" when unknown. */
export function elapsedLabel(since, now) {
  if (typeof since !== "number") return "";
  const minutes = Math.floor(Math.max(0, now - since) / 60e3);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

/** "general-purpose" → "General purpose"; a plugin's "plugin:file-analyzer" → "File analyzer". */
export function subagentName(type) {
  const name = typeof type === "string" ? type.split(":").pop().replace(/[-_]+/g, " ").trim() : "";
  return name ? name[0].toUpperCase() + name.slice(1) : "Sub-agent";
}

/** Whether Claude Code's settings text runs Photocard's hook. */
export function hookConnected(settingsText) {
  return typeof settingsText === "string" && settingsText.includes(HOOK_SCRIPT);
}

// ---------------------------------------------------------------- size

/** The card's height for what it shows: rows plus gaps plus padding. */
export function goalCardHeight({
  agent, tasks = 0, more = false, cheer = false, tasksFolded = false,
  subagents = 0, subagentsMore = false, subagentsFolded = false,
}) {
  const r = GOAL_ROWS;
  const list = (n) => n * r.task + (n - 1) * r.taskGap;
  let rows;
  if (!agent) rows = [r.header, r.hint];
  else {
    rows = [r.header, r.chip, r.title];
    const hasTasks = tasks > 0 || tasksFolded, hasSubagents = subagents > 0 || subagentsFolded;
    if (hasTasks) {
      if (!tasksFolded) rows.push(list(tasks));
      if (!tasksFolded && more) rows.push(r.more);
      rows.push(r.footer);
      if (cheer) rows.push(r.cheer);
    }
    if (hasSubagents) {
      rows.push(r.subHead);
      if (!subagentsFolded) rows.push(list(subagents));
      if (!subagentsFolded && subagentsMore) rows.push(r.more);
    }
    if (!hasTasks && !hasSubagents) rows.push(r.hint);
  }
  return r.pad * 2 + rows.reduce((sum, h) => sum + h, 0) + r.gap * (rows.length - 1);
}
