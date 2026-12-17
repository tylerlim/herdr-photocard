import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SUBAGENT_EVENTS, applySubagentEvent, emptyGoal } from "../mods/photocard/hook/goal-state.mjs";
import { hasAnyGoalHook, hasGoalHooks, hookCommand, withGoalHooks, withoutGoalHooks, TOOL_MATCHER } from "../mods/photocard/hook/claude-settings.mjs";
import {
  GOAL_ROWS, SUBAGENT_DONE_KEEP_MS, SUBAGENT_STALE_MS, goalCardHeight, parseGoal, subagentName, visibleSubagents,
} from "../mods/photocard/session.js";

const SESSION = "5d2c8a10-1b2c-4d3e-8f90-123456789abc";
const NOW = 1_765_890_000_000;
const start = (id, type = "Explore", extra = {}) => ({ session_id: SESSION, cwd: "C:\\src\\app", hook_event_name: "SubagentStart", agent_id: id, agent_type: type, ...extra });
const stop = (id, type = "Explore") => ({ session_id: SESSION, cwd: "C:\\src\\app", hook_event_name: "SubagentStop", agent_id: id, agent_type: type, last_assistant_message: "found it" });
const fresh = () => emptyGoal(SESSION, "C:\\src\\app");

describe("applySubagentEvent", () => {
  test("SubagentStart adds a running sub-agent and SubagentStop marks it done", () => {
    assert.deepEqual(SUBAGENT_EVENTS, ["SubagentStart", "SubagentStop"]);
    const running = applySubagentEvent(fresh(), start("agent-1"), NOW);
    assert.deepEqual(running.subagents, [{ id: "agent-1", type: "Explore", status: "running", started: NOW, ended: null }]);
    assert.equal(running.updated, NOW);
    assert.deepEqual(running.tasks, []);
    const done = applySubagentEvent(running, stop("agent-1"), NOW + 90e3);
    assert.deepEqual(done.subagents, [{ id: "agent-1", type: "Explore", status: "done", started: NOW, ended: NOW + 90e3 }]);
  });

  test("never mutates the goal, and keeps its tasks", () => {
    const goal = { ...fresh(), tasks: [{ id: "1", text: "A", active: null, status: "pending" }] };
    const snapshot = JSON.stringify(goal);
    const next = applySubagentEvent(goal, start("agent-1"), NOW);
    assert.equal(JSON.stringify(goal), snapshot);
    assert.deepEqual(next.tasks, goal.tasks);
  });

  test("returns the same goal when the event changes nothing", () => {
    const running = applySubagentEvent(fresh(), start("agent-1"), NOW);
    assert.equal(applySubagentEvent(running, start("agent-1"), NOW + 5e3), running, "a repeated start");
    const done = applySubagentEvent(running, stop("agent-1"), NOW + 9e3);
    assert.equal(applySubagentEvent(done, stop("agent-1"), NOW + 12e3), done, "a repeated stop");
    for (const odd of [{ ...start(""), agent_id: "" }, { ...start("x"), agent_id: 7 }, { ...start("x"), hook_event_name: "PostToolUse" }, null]) {
      assert.equal(applySubagentEvent(running, odd, NOW), running, JSON.stringify(odd));
    }
  });

  test("a stop whose start was missed still shows as done", () => {
    const done = applySubagentEvent(fresh(), stop("agent-9", "Plan"), NOW);
    assert.deepEqual(done.subagents, [{ id: "agent-9", type: "Plan", status: "done", started: null, ended: NOW }]);
  });

  test("cleans the type, and keeps only the newest 30", () => {
    const odd = applySubagentEvent(fresh(), start("a", "  code-reviewer \n"), NOW);
    assert.equal(odd.subagents[0].type, "code-reviewer");
    assert.equal(applySubagentEvent(fresh(), start("b", 42), NOW).subagents[0].type, null);
    let goal = fresh();
    for (let i = 1; i <= 35; i++) goal = applySubagentEvent(goal, start(`agent-${i}`), NOW + i);
    assert.equal(goal.subagents.length, 30);
    assert.equal(goal.subagents[0].id, "agent-6");
  });

  test("an older goal file without sub-agents gets them, and cwd follows the session", () => {
    const { subagents: _none, ...old } = fresh();
    const next = applySubagentEvent(old, start("agent-1", "Explore", { cwd: "C:\\src\\app\\web" }), NOW);
    assert.equal(next.subagents.length, 1);
    assert.equal(next.cwd, "C:\\src\\app\\web");
    assert.equal(next.root, "C:\\src\\app");
  });
});

const SCRIPT = "C:/Users/me/.config/herdr-app/mods/photocard/hook/photocard-goal.mjs";
const CMD = hookCommand(SCRIPT);
const theirs = { model: "opus", hooks: { SubagentStop: [{ hooks: [{ type: "command", command: "echo theirs" }] }] } };
/** What 0.2.0 installed: the task list and SessionEnd only, at an older path. */
const older = {
  model: "opus",
  hooks: {
    PostToolUse: [{ matcher: TOOL_MATCHER, hooks: [{ type: "command", command: "node 'D:/old/photocard-goal.mjs'", timeout: 10 }] }],
    SessionEnd: [{ hooks: [{ type: "command", command: "node 'D:/old/photocard-goal.mjs'", timeout: 1 }] }],
  },
};

describe("Claude Code settings with the sub-agent events", () => {
  test("a new install adds SubagentStart and SubagentStop for every agent type, after the user's own", () => {
    const out = withGoalHooks(theirs, CMD);
    assert.deepEqual(out.hooks.SubagentStart, [{ hooks: [{ type: "command", command: CMD, timeout: 10 }] }]);
    assert.deepEqual(out.hooks.SubagentStop, [theirs.hooks.SubagentStop[0], { hooks: [{ type: "command", command: CMD, timeout: 10 }] }]);
    assert.equal(hasGoalHooks(out), true);
    assert.deepEqual(withoutGoalHooks(out), theirs);
  });

  test("an older install is completed where it is: its hooks get the new path, the sub-agent events are added", () => {
    assert.equal(hasGoalHooks(older), false);
    assert.equal(hasAnyGoalHook(older), true);
    const out = withGoalHooks(older, CMD);
    assert.deepEqual(Object.keys(out.hooks), ["PostToolUse", "SessionEnd", "SubagentStart", "SubagentStop"]);
    assert.deepEqual(out.hooks.PostToolUse, [{ matcher: TOOL_MATCHER, hooks: [{ type: "command", command: CMD, timeout: 10 }] }]);
    assert.deepEqual(out.hooks.SessionEnd, [{ hooks: [{ type: "command", command: CMD, timeout: 1 }] }]);
    assert.equal(out.hooks.SubagentStart[0].hooks[0].command, CMD);
    assert.equal(withGoalHooks(out, CMD), out, "nothing left to change");
  });

  test("hasAnyGoalHook is false without Photocard's hooks, and refuses odd sub-agent sections", () => {
    assert.equal(hasAnyGoalHook(theirs), false);
    assert.equal(hasAnyGoalHook(null), false);
    assert.throws(() => withGoalHooks({ hooks: { SubagentStart: "x" } }, CMD), /unexpected shape/);
  });
});

const HOOK = fileURLToPath(new URL("../mods/photocard/hook/photocard-goal.mjs", import.meta.url));
const SETUP = fileURLToPath(new URL("../mods/photocard/hook/setup.mjs", import.meta.url));

describe("the hook and setup scripts", () => {
  let home;
  beforeEach(() => { home = mkdtempSync(join(tmpdir(), "photocard-")); });
  afterEach(() => rmSync(home, { recursive: true, force: true }));
  const env = () => ({ ...process.env, HERDR_APP_HOME: join(home, "app"), CLAUDE_CONFIG_DIR: join(home, "claude") });
  const hook = (payload) => spawnSync(process.execPath, [HOOK], { input: JSON.stringify(payload), env: env(), encoding: "utf8" });
  const setup = (...args) => spawnSync(process.execPath, [SETUP, ...args], { env: env(), encoding: "utf8" });
  const goalFile = () => join(home, "app", "photocard", "goals", `${SESSION}.json`);

  test("the hook records sub-agents next to the task list, silently", () => {
    hook({ session_id: SESSION, cwd: "C:\\src\\app", hook_event_name: "PostToolUse", tool_name: "TaskCreate", tool_input: { subject: "A" }, tool_response: { task: { id: "1" } } });
    const started = hook(start("agent-1"));
    assert.equal(started.status, 0);
    assert.equal(started.stdout + started.stderr, "");
    hook(stop("agent-1"));
    const goal = JSON.parse(readFileSync(goalFile(), "utf8"));
    assert.equal(goal.tasks.length, 1);
    assert.deepEqual(goal.subagents.map((s) => [s.id, s.type, s.status]), [["agent-1", "Explore", "done"]]);
  });

  test("setup reports an older install as connected, and install completes it", () => {
    mkdirSync(join(home, "claude"), { recursive: true });
    writeFileSync(join(home, "claude", "settings.json"), JSON.stringify(older, null, 2));
    assert.match(setup("status").stdout, /^connected$/m, "so the installer keeps refreshing it on updates");
    const run = setup("install");
    assert.equal(run.status, 0, run.stderr);
    const out = JSON.parse(readFileSync(join(home, "claude", "settings.json"), "utf8"));
    assert.equal(hasGoalHooks(out), true);
    assert.match(out.hooks.SubagentStop[0].hooks[0].command, /photocard-goal\.mjs/);
  });
});

describe("parseGoal with sub-agents", () => {
  const file = (subagents) => JSON.stringify({ version: 1, session: SESSION, cwd: "C:\\src", updated: NOW, tasks: [], subagents });

  test("reads the sub-agents, dropping entries it can't use", () => {
    const goal = parseGoal(file([
      { id: "a", type: "Explore", status: "running", started: NOW, ended: null },
      { id: "b", type: null, status: "done", started: null, ended: NOW },
      { id: "", type: "x", status: "running", started: NOW },
      { id: "c", type: "x", status: "lost", started: NOW },
      { id: "d", type: 3, status: "done", started: "soon", ended: NOW },
      null,
    ]));
    assert.deepEqual(goal.subagents, [
      { id: "a", type: "Explore", status: "running", started: NOW, ended: null },
      { id: "b", type: null, status: "done", started: null, ended: NOW },
      { id: "d", type: null, status: "done", started: null, ended: NOW },
    ]);
  });

  test("an older file without sub-agents has none", () => {
    assert.deepEqual(parseGoal(file(undefined)).subagents, []);
    assert.deepEqual(parseGoal(file("x")).subagents, []);
  });
});

describe("subagentName", () => {
  test("turns an agent type into a short name", () => {
    assert.equal(subagentName("Explore"), "Explore");
    assert.equal(subagentName("general-purpose"), "General purpose");
    assert.equal(subagentName("code_reviewer"), "Code reviewer");
    assert.equal(subagentName("understand-anything:file-analyzer"), "File analyzer");
    assert.equal(subagentName(null), "Sub-agent");
    assert.equal(subagentName("  "), "Sub-agent");
  });
});

describe("visibleSubagents", () => {
  const running = (id, minutesAgo) => ({ id, type: "Explore", status: "running", started: NOW - minutesAgo * 60e3, ended: null });
  const done = (id, minutesAgo) => ({ id, type: "Plan", status: "done", started: null, ended: NOW - minutesAgo * 60e3 });

  test("running ones first, newest first, then the ones that just finished", () => {
    const view = visibleSubagents([done("d1", 2), running("r1", 5), done("d2", 1), running("r2", 0)], NOW, 3);
    assert.deepEqual(view.rows, [
      { id: "r2", name: "Explore", running: true, time: "now" },
      { id: "r1", name: "Explore", running: true, time: "5m" },
      { id: "d2", name: "Plan", running: false, time: "Done" },
    ]);
    assert.equal(view.more, 1);
    assert.equal(view.running, 2);
  });

  test("hides finished ones after a while, and running ones that never reported back", () => {
    const keep = SUBAGENT_DONE_KEEP_MS / 60e3, stale = SUBAGENT_STALE_MS / 60e3;
    const view = visibleSubagents([done("old", keep + 1), done("new", keep - 1), running("lost", stale + 1), { ...running("x", 0), started: null }], NOW);
    assert.deepEqual(view.rows.map((r) => r.id), ["new"]);
    assert.equal(view.running, 0);
    assert.deepEqual(visibleSubagents(undefined, NOW), { rows: [], more: 0, running: 0 });
  });

  test("shows two by default", () => {
    const view = visibleSubagents([running("a", 1), running("b", 2), running("c", 3)], NOW);
    assert.equal(view.rows.length, 2);
    assert.equal(view.more, 1);
  });
});

describe("goalCardHeight with sub-agents", () => {
  const r = GOAL_ROWS;
  const list = (n) => n * r.task + (n - 1) * r.taskGap;
  const height = (rows) => r.pad * 2 + rows.reduce((a, b) => a + b, 0) + r.gap * (rows.length - 1);

  test("sub-agents take the hint's place when there are no tasks", () => {
    assert.equal(goalCardHeight({ agent: true, subagents: 2 }), height([r.header, r.chip, r.title, r.subHead, list(2)]));
  });

  test("sub-agents follow the task list, with their own +N more", () => {
    assert.equal(
      goalCardHeight({ agent: true, tasks: 3, more: true, cheer: true, subagents: 1, subagentsMore: true }),
      height([r.header, r.chip, r.title, list(3), r.more, r.footer, r.cheer, r.subHead, list(1), r.more]),
    );
  });

  test("without sub-agents the height is what it was", () => {
    assert.equal(goalCardHeight({ agent: true, tasks: 2 }), height([r.header, r.chip, r.title, list(2), r.footer]));
    assert.equal(goalCardHeight({ agent: true }), height([r.header, r.chip, r.title, r.hint]));
  });
});
