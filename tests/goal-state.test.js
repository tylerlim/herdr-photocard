import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { applyTaskEvent, emptyGoal, validSessionId, TASK_TOOLS } from "../mods/photocard/hook/goal-state.mjs";

const SESSION = "5d2c8a10-1b2c-4d3e-8f90-123456789abc";
const NOW = 1_765_890_000_000;
const create = (subject, response, extra = {}) => ({
  session_id: SESSION, cwd: "C:\\src\\app", hook_event_name: "PostToolUse",
  tool_name: "TaskCreate", tool_input: { subject, description: "d", ...extra }, tool_response: response,
});
const update = (input, response) => ({ session_id: SESSION, cwd: "C:\\src\\app", tool_name: "TaskUpdate", tool_input: input, tool_response: response });
const start = () => emptyGoal(SESSION, "C:\\src\\app");

describe("goal files", () => {
  test("an empty goal records the session, folder and app", () => {
    assert.deepEqual(start(), { version: 1, session: SESSION, cwd: "C:\\src\\app", root: "C:\\src\\app", app: "claude-code", updated: 0, tasks: [] });
  });

  test("session ids must be safe file names", () => {
    assert.equal(validSessionId(SESSION), true);
    assert.equal(validSessionId("abc_DEF-123"), true);
    for (const bad of ["", "../x", "a/b", "a\\b", "a.b", "x".repeat(129), null, 42]) assert.equal(validSessionId(bad), false, String(bad));
  });

  test("the hook listens to exactly the checklist tools", () => {
    assert.deepEqual(TASK_TOOLS, ["TaskCreate", "TaskUpdate", "TodoWrite"]);
  });
});

describe("TaskCreate", () => {
  test("takes the id from the structured result", () => {
    const goal = applyTaskEvent(start(), create("Setup theme", { task: { id: "1", subject: "Setup theme" } }, { activeForm: "Setting up" }), NOW);
    assert.deepEqual(goal.tasks, [{ id: "1", text: "Setup theme", active: "Setting up", status: "pending" }]);
    assert.equal(goal.updated, NOW);
  });

  test("falls back to the text result, then to the next free id", () => {
    const a = applyTaskEvent(start(), create("A", "Task #7 created successfully: A"), NOW);
    assert.equal(a.tasks[0].id, "7");
    const b = applyTaskEvent(a, create("B", undefined), NOW);
    assert.equal(b.tasks[1].id, "8");
  });

  test("reads repaired key names and trims long text", () => {
    const goal = applyTaskEvent(start(), create("  " + "x".repeat(300) + "  ", { task: { id: "1" } }, { active_form: "Doing" }), NOW);
    assert.equal(goal.tasks[0].text.length, 200);
    assert.equal(goal.tasks[0].active, "Doing");
  });

  test("the same id again replaces the task instead of adding one", () => {
    const once = applyTaskEvent(start(), create("A", { task: { id: "1" } }), NOW);
    const twice = applyTaskEvent(once, create("A2", { task: { id: "1" } }), NOW);
    assert.deepEqual(twice.tasks.map((t) => t.text), ["A2"]);
  });
});

describe("TaskUpdate", () => {
  const base = () => [create("A", { task: { id: "1" } }), create("B", { task: { id: "2" } })]
    .reduce((g, e) => applyTaskEvent(g, e, NOW), start());

  test("changes status and subject; other tasks stay", () => {
    const goal = applyTaskEvent(base(), update({ taskId: "1", status: "in_progress", subject: "A!" }), NOW + 1);
    assert.deepEqual(goal.tasks[0], { id: "1", text: "A!", active: null, status: "in_progress" });
    assert.equal(goal.tasks[1].status, "pending");
    assert.equal(goal.updated, NOW + 1);
  });

  test("deleted removes the task", () => {
    assert.deepEqual(applyTaskEvent(base(), update({ taskId: "2", status: "deleted" }), NOW).tasks.map((t) => t.id), ["1"]);
  });

  test("accepts repaired id keys and the id in the result", () => {
    assert.equal(applyTaskEvent(base(), update({ task_id: "2", status: "completed" }), NOW).tasks[1].status, "completed");
    assert.equal(applyTaskEvent(base(), update({ status: "completed" }, { success: true, taskId: "1" }), NOW).tasks[0].status, "completed");
  });

  test("a task created before the hook was installed is added when it first changes", () => {
    const goal = applyTaskEvent(start(), update({ taskId: "4", status: "in_progress" }), NOW);
    assert.deepEqual(goal.tasks, [{ id: "4", text: "Task 4", active: null, status: "in_progress" }]);
  });

  test("unknown statuses and missing ids change nothing", () => {
    const before = base();
    assert.equal(applyTaskEvent(before, update({ taskId: "1", status: "exploded" }), NOW).tasks[0].status, "pending");
    assert.equal(applyTaskEvent(before, update({ status: "completed" }), NOW), before);
  });
});

describe("TodoWrite and the rest", () => {
  test("TodoWrite replaces the whole list", () => {
    const event = { session_id: SESSION, cwd: "C:\\src\\app", tool_name: "TodoWrite", tool_input: { todos: [
      { content: "One", status: "completed", activeForm: "Doing one" },
      { content: "Two", status: "in_progress", activeForm: "Doing two" },
      { content: "Three", status: "weird" },
    ] } };
    assert.deepEqual(applyTaskEvent(start(), event, NOW).tasks, [
      { id: "1", text: "One", active: "Doing one", status: "completed" },
      { id: "2", text: "Two", active: "Doing two", status: "in_progress" },
      { id: "3", text: "Three", active: null, status: "pending" },
    ]);
  });

  test("other tools and malformed input return the goal unchanged", () => {
    const goal = start();
    assert.equal(applyTaskEvent(goal, { tool_name: "Bash", tool_input: {} }, NOW), goal);
    assert.equal(applyTaskEvent(goal, { tool_name: "TodoWrite", tool_input: { todos: "nope" } }, NOW), goal);
    assert.equal(applyTaskEvent(goal, { tool_name: "TaskCreate", tool_input: null }, NOW), goal);
  });

  test("never mutates the goal it is given", () => {
    const goal = applyTaskEvent(start(), create("A", { task: { id: "1" } }), NOW);
    const snapshot = JSON.stringify(goal);
    applyTaskEvent(goal, update({ taskId: "1", status: "completed" }), NOW);
    applyTaskEvent(goal, create("B", { task: { id: "2" } }), NOW);
    assert.equal(JSON.stringify(goal), snapshot);
  });

  test("keeps the folder up to date and caps the list", () => {
    let goal = start();
    for (let i = 1; i <= 120; i++) goal = applyTaskEvent(goal, create(`T${i}`, { task: { id: String(i) } }), NOW);
    assert.equal(goal.tasks.length, 100);
    const moved = applyTaskEvent(goal, { ...create("X", { task: { id: "1" } }), cwd: "D:\\other" }, NOW);
    assert.equal(moved.cwd, "D:\\other");
    assert.equal(moved.root, "C:\\src\\app", "the first folder is kept for matching");
  });
});
