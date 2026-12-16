import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  DONE_KEEP_MS, GOAL_MAX_AGE_MS, agentKind, cheerPoints, cleanTitle, elapsedLabel, goalCardHeight, hookConnected, normPath,
  parseGoal, pickAgent, pickGoal, sessionTitle, statusLabel, summarize, visibleTasks,
} from "../mods/photocard/session.js";

const NOW = 1_765_890_000_000;
const agent = (over) => ({ address: "a", pane: "p1", status: "working", since: NOW - 60e3, app: "claude-code",
  program: { name: "Claude Code" }, title: "✳ Build theme", pane_name: null, seq: 1, focused: false, ...over });
const task = (id, status, text = `Task ${id}`) => ({ id, text, active: null, status });
const goal = (over) => ({ version: 1, session: "s", cwd: "C:\\src\\app", app: "claude-code", updated: NOW - 1000, tasks: [], ...over });

describe("pickAgent", () => {
  test("the focused agent wins", () => {
    const list = [agent({ pane: "p1", seq: 9 }), agent({ pane: "p2", seq: 1, focused: true })];
    assert.equal(pickAgent(list, null).pane, "p2");
  });

  test("else the agent in the focused pane", () => {
    const list = [agent({ pane: "p1", seq: 9 }), agent({ pane: "p2", seq: 1 })];
    assert.equal(pickAgent(list, { pane: "p2" }).pane, "p2");
  });

  test("else the one that changed most recently; none without agents", () => {
    const list = [agent({ pane: "p1", seq: 3 }), agent({ pane: "p2", seq: 7 }), agent({ pane: "p3", seq: 5 })];
    assert.equal(pickAgent(list, { pane: "shell" }).pane, "p2");
    assert.equal(pickAgent([], { pane: "p1" }), null);
    assert.equal(pickAgent(undefined, null), null);
  });
});

describe("paths and goals", () => {
  test("normPath compares Windows and POSIX spellings", () => {
    assert.equal(normPath("C:\\Users\\Me\\src\\"), "c:/users/me/src");
    assert.equal(normPath("/c/Users/Me/src"), "c:/users/me/src");
    assert.equal(normPath("/home/me/src/", false), "/home/me/src");
    assert.equal(normPath("/Home/Me", false), "/Home/Me");
    assert.equal(normPath(""), null);
    assert.equal(normPath(null), null);
  });

  test("parseGoal accepts version 1 goals and cleans tasks", () => {
    const text = JSON.stringify(goal({ root: "C:\\src", tasks: [task("1", "completed"), { id: 2, text: "x", status: "odd" }, { nope: true }] }));
    const parsed = parseGoal(text);
    assert.equal(parsed.root, "C:\\src");
    assert.deepEqual(parsed.tasks, [task("1", "completed", "Task 1"), { id: "2", text: "x", active: null, status: "pending" }]);
    for (const bad of ["", "nope", "[]", JSON.stringify({ version: 2, tasks: [] }), JSON.stringify({ version: 1 })]) assert.equal(parseGoal(bad), null, bad);
  });

  test("pickGoal: the same folder (where it started or is now), fresh, newest first", () => {
    const at = { cwd: "C:\\src\\app", kind: "claude-code" };
    const goals = [
      goal({ session: "old", updated: NOW - GOAL_MAX_AGE_MS - 1 }),
      goal({ session: "other", cwd: "D:\\elsewhere", updated: NOW }),
      goal({ session: "a", updated: NOW - 5000 }),
      goal({ session: "b", cwd: "c:/src/app/sub", root: "C:/src/app", updated: NOW - 2000 }),
      goal({ session: "c", cwd: "C:\\src\\application", updated: NOW }),
      goal({ session: "d", cwd: "C:\\src\\app\\deeper", updated: NOW }),
    ];
    assert.equal(pickGoal(goals, at, NOW, true).session, "b");
    assert.equal(pickGoal(goals, { cwd: "C:\\nowhere" }, NOW, true), null);
    assert.equal(pickGoal(goals, { cwd: null }, NOW, true), null);
  });

  test("pickGoal: a parent folder doesn't match, so a pane in your home folder shows nothing", () => {
    assert.equal(pickGoal([goal({ cwd: "C:\\Users\\me\\src\\app" })], { cwd: "C:\\Users\\me" }, NOW, true), null);
  });

  test("pickGoal: another agent's goal doesn't show on this one", () => {
    const goals = [goal({ app: "claude-code" })];
    assert.equal(pickGoal(goals, { cwd: "C:\\src\\app", kind: "codex" }, NOW, true), null);
    assert.equal(pickGoal(goals, { cwd: "C:\\src\\app", kind: null }, NOW, true).app, "claude-code");
  });

  test("pickGoal: a finished list fades out after a while, so a new session doesn't inherit it", () => {
    const done = [task("1", "completed"), task("2", "completed")];
    const at = { cwd: "C:\\src\\app" };
    assert.ok(pickGoal([goal({ tasks: done, updated: NOW - DONE_KEEP_MS + 1000 })], at, NOW, true));
    assert.equal(pickGoal([goal({ tasks: done, updated: NOW - DONE_KEEP_MS - 1000 })], at, NOW, true), null);
    assert.ok(pickGoal([goal({ tasks: [...done, task("3", "pending")], updated: NOW - DONE_KEEP_MS - 1000 })], at, NOW, true));
  });

  test("agentKind: what the agent reported, else its program", () => {
    assert.equal(agentKind(agent()), "claude-code");
    assert.equal(agentKind(agent({ app: null, program: { key: "claude" } })), "claude-code");
    assert.equal(agentKind(agent({ app: null, program: { key: "codex" } })), "codex");
    assert.equal(agentKind(agent({ app: null, program: { key: "agent" } })), null);
    assert.equal(agentKind(agent({ app: null, program: null })), null);
  });
});

describe("summaries", () => {
  test("summarize counts done tasks and finds the active one", () => {
    const tasks = [task("1", "completed"), task("2", "completed"), task("3", "in_progress"), task("4", "pending")];
    assert.deepEqual(summarize(tasks), { total: 4, done: 2, percent: 50, active: tasks[2] });
    assert.deepEqual(summarize([]), { total: 0, done: 0, percent: 0, active: null });
    assert.equal(summarize([task("1", "completed"), task("2", "pending"), task("3", "pending")]).percent, 33);
  });

  test("visibleTasks keeps the active task in a window of at most four", () => {
    const tasks = ["completed", "completed", "completed", "completed", "in_progress", "pending", "pending"].map((s, i) => task(String(i + 1), s));
    const view = visibleTasks(tasks, 4);
    assert.deepEqual(view.rows.map((t) => t.id), ["4", "5", "6", "7"]);
    assert.equal(view.more, 3);
    assert.deepEqual(visibleTasks(tasks.slice(0, 3), 4), { rows: tasks.slice(0, 3), more: 0 });
  });

  test("without an active task, the window starts before the first unfinished one", () => {
    const tasks = ["completed", "completed", "completed", "pending", "pending", "pending"].map((s, i) => task(String(i + 1), s));
    assert.deepEqual(visibleTasks(tasks, 4).rows.map((t) => t.id), ["3", "4", "5", "6"]);
    const finished = tasks.map((t) => ({ ...t, status: "completed" }));
    assert.deepEqual(visibleTasks(finished, 4).rows.map((t) => t.id), ["3", "4", "5", "6"]);
  });

  test("cheer points: 50 per finished task", () => {
    assert.equal(cheerPoints({ done: 3 }), 150);
  });
});

describe("labels", () => {
  test("cleanTitle drops spinner and status glyphs", () => {
    assert.equal(cleanTitle("✳ Build theme"), "Build theme");
    assert.equal(cleanTitle("⠐ Working on it"), "Working on it");
    assert.equal(cleanTitle("  ● • Done  "), "Done");
    assert.equal(cleanTitle(null), "");
  });

  test("sessionTitle: pane name, else title, else program", () => {
    assert.equal(sessionTitle(agent({ pane_name: "Theme work" })), "Theme work");
    assert.equal(sessionTitle(agent()), "Build theme");
    assert.equal(sessionTitle(agent({ title: "✳" })), "Claude Code");
    assert.equal(sessionTitle(agent({ title: "", program: null })), "Agent");
  });

  test("statusLabel and elapsedLabel", () => {
    assert.deepEqual(["working", "blocked", "done", "idle", "odd"].map(statusLabel), ["Working", "Needs you", "Done", "Idle", "Idle"]);
    assert.equal(elapsedLabel(NOW - 20e3, NOW), "now");
    assert.equal(elapsedLabel(NOW - 12 * 60e3, NOW), "12m");
    assert.equal(elapsedLabel(NOW - 3 * 3600e3, NOW), "3h");
    assert.equal(elapsedLabel(NOW - 49 * 3600e3, NOW), "2d");
    assert.equal(elapsedLabel(null, NOW), "");
    assert.equal(elapsedLabel(NOW + 5000, NOW), "now");
  });

  test("hookConnected looks for the hook script in Claude Code's settings", () => {
    assert.equal(hookConnected('{"hooks":{"PostToolUse":[{"hooks":[{"command":"node \\"C:/x/photocard-goal.mjs\\""}]}]}}'), true);
    assert.equal(hookConnected('{"hooks":{}}'), false);
    assert.equal(hookConnected(null), false);
  });
});

describe("goalCardHeight", () => {
  test("adds up fixed rows so the photo can be sized around the card", () => {
    const none = goalCardHeight({ agent: false });
    const hint = goalCardHeight({ agent: true, tasks: 0 });
    const four = goalCardHeight({ agent: true, tasks: 4, more: false, cheer: false });
    const more = goalCardHeight({ agent: true, tasks: 4, more: true, cheer: false });
    const cheer = goalCardHeight({ agent: true, tasks: 4, more: true, cheer: true });
    assert.ok(none < hint && hint < four && four < more && more < cheer);
    assert.equal(more - four, cheer - more);
  });
});
