// A session's task list and sub-agents as Photocard keeps them: one hook event at a time,
// never mutating.
// Pure, so the hook (Node) and the tests share it. The mod itself never imports this file.

export const GOAL_VERSION = 1;
export const TASK_TOOLS = Object.freeze(["TaskCreate", "TaskUpdate", "TodoWrite"]);
export const SUBAGENT_EVENTS = Object.freeze(["SubagentStart", "SubagentStop"]);

const STATUSES = new Set(["pending", "in_progress", "completed"]);
const MAX_TASKS = 100;
const MAX_TEXT = 200;
const MAX_SUBAGENTS = 30;
const MAX_ID = 128;
const SESSION_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** Session ids become file names, so only plain ids are accepted. */
export function validSessionId(id) {
  return typeof id === "string" && SESSION_ID.test(id);
}

export function emptyGoal(session, cwd, app = "claude-code") {
  return { version: GOAL_VERSION, session, cwd: cwd ?? null, root: cwd ?? null, app, updated: 0, tasks: [] };
}

/**
 * The goal after one PostToolUse event (`{tool_name, tool_input, tool_response, cwd}`), or the
 * same goal object when the event changes nothing. Claude Code may repair near-miss keys, so
 * both spellings are read.
 */
export function applyTaskEvent(goal, event, now) {
  const input = event?.tool_input;
  if (!input || typeof input !== "object") return goal;
  let tasks;
  if (event.tool_name === "TaskCreate") tasks = created(goal.tasks, input, event.tool_response);
  else if (event.tool_name === "TaskUpdate") tasks = updated(goal.tasks, input, event.tool_response);
  else if (event.tool_name === "TodoWrite") tasks = written(input);
  if (!tasks) return goal;
  // cwd follows the session; root stays where it started, so the pane it runs in still matches.
  return { ...goal, cwd: event.cwd ?? goal.cwd, root: goal.root ?? event.cwd ?? null, updated: now, tasks: tasks.slice(-MAX_TASKS) };
}

/**
 * The goal after a SubagentStart or SubagentStop event (`{agent_id, agent_type, cwd}`), or the
 * same goal object when it changes nothing. A stop whose start was missed adds a finished one.
 */
export function applySubagentEvent(goal, event, now) {
  const id = typeof event?.agent_id === "string" ? event.agent_id.trim().slice(0, MAX_ID) : "";
  if (!id || !SUBAGENT_EVENTS.includes(event.hook_event_name)) return goal;
  const list = Array.isArray(goal.subagents) ? goal.subagents : [];
  const old = list.find((a) => a.id === id);
  const type = clean(event.agent_type) || old?.type || null;
  let subagents;
  if (event.hook_event_name === "SubagentStart") {
    if (old) return goal;
    subagents = [...list, { id, type, status: "running", started: now, ended: null }];
  } else if (old) {
    if (old.status === "done") return goal;
    subagents = list.map((a) => (a.id === id ? { ...a, type, status: "done", ended: now } : a));
  } else {
    subagents = [...list, { id, type, status: "done", started: null, ended: now }];
  }
  return { ...goal, cwd: event.cwd ?? goal.cwd, root: goal.root ?? event.cwd ?? null, updated: now, subagents: subagents.slice(-MAX_SUBAGENTS) };
}

function created(tasks, input, response) {
  const text = clean(input.subject ?? input.title);
  if (!text) return null;
  const id = createdId(response) ?? nextId(tasks);
  const task = { id, text, active: clean(input.activeForm ?? input.active_form) || null, status: "pending" };
  const at = tasks.findIndex((t) => t.id === id);
  return at < 0 ? [...tasks, task] : tasks.map((t, i) => (i === at ? task : t));
}

function updated(tasks, input, response) {
  const raw = input.taskId ?? input.task_id ?? input.id ?? response?.taskId;
  if (raw === undefined || raw === null || raw === "") return null;
  const id = String(raw);
  if (input.status === "deleted") return tasks.filter((t) => t.id !== id);
  const status = STATUSES.has(input.status) ? input.status : undefined;
  const text = clean(input.subject);
  const active = clean(input.activeForm ?? input.active_form);
  if (!status && !text && !active) return null;
  const old = tasks.find((t) => t.id === id) ?? { id, text: `Task ${id}`, active: null, status: "pending" };
  const task = { ...old, ...(text && { text }), ...(active && { active }), ...(status && { status }) };
  return tasks.some((t) => t.id === id) ? tasks.map((t) => (t.id === id ? task : t)) : [...tasks, task];
}

function written(input) {
  if (!Array.isArray(input.todos)) return null;
  return input.todos
    .map((todo, i) => ({
      id: String(i + 1),
      text: clean(todo?.content ?? todo?.subject),
      active: clean(todo?.activeForm ?? todo?.active_form) || null,
      status: STATUSES.has(todo?.status) ? todo.status : "pending",
    }))
    .filter((t) => t.text);
}

function createdId(response) {
  const id = response?.task?.id ?? response?.taskId;
  if (id !== undefined && id !== null && id !== "") return String(id);
  const match = typeof response === "string" ? /Task #(\w+)/.exec(response) : null;
  return match ? match[1] : null;
}

function nextId(tasks) {
  const numbers = tasks.map((t) => Number(t.id)).filter(Number.isInteger);
  return String((numbers.length ? Math.max(...numbers) : 0) + 1);
}

function clean(text) {
  return typeof text === "string" ? text.trim().replace(/\s+/g, " ").slice(0, MAX_TEXT) : "";
}
