import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = fileURLToPath(new URL("../mods/photocard/hook/photocard-goal.mjs", import.meta.url));
const SETUP = fileURLToPath(new URL("../mods/photocard/hook/setup.mjs", import.meta.url));
const SESSION = "5d2c8a10-1b2c-4d3e-8f90-123456789abc";

let home;
beforeEach(() => { home = mkdtempSync(join(tmpdir(), "photocard-")); });
afterEach(() => rmSync(home, { recursive: true, force: true }));

const goalsDir = () => join(home, "app", "photocard", "goals");
const goalFile = (id = SESSION) => join(goalsDir(), `${id}.json`);
const env = () => ({ ...process.env, HERDR_APP_HOME: join(home, "app"), CLAUDE_CONFIG_DIR: join(home, "claude") });
const hook = (payload) => spawnSync(process.execPath, [HOOK], { input: typeof payload === "string" ? payload : JSON.stringify(payload), env: env(), encoding: "utf8" });
const hookAsync = (payload) => new Promise((resolve) => {
  const child = spawn(process.execPath, [HOOK], { env: env() });
  child.on("close", resolve);
  child.stdin.end(JSON.stringify(payload));
});
const setup = (...args) => spawnSync(process.execPath, [SETUP, ...args], { env: env(), encoding: "utf8" });
const event = (tool, input, response) => ({ session_id: SESSION, cwd: "C:\\src\\app", hook_event_name: "PostToolUse", tool_name: tool, tool_input: input, tool_response: response });

describe("the hook script", () => {
  test("creates and updates the session's goal file, silently", () => {
    const first = hook(event("TaskCreate", { subject: "Setup theme" }, { task: { id: "1" } }));
    assert.equal(first.status, 0);
    assert.equal(first.stdout, "");
    assert.equal(first.stderr, "");
    hook(event("TaskUpdate", { taskId: "1", status: "in_progress" }));
    const goal = JSON.parse(readFileSync(goalFile(), "utf8"));
    assert.equal(goal.session, SESSION);
    assert.equal(goal.cwd, "C:\\src\\app");
    assert.deepEqual(goal.tasks, [{ id: "1", text: "Setup theme", active: null, status: "in_progress" }]);
    assert.deepEqual(readdirSync(goalsDir()), [`${SESSION}.json`], "no temporary or lock files left");
  });

  test("SessionEnd deletes the session's file", () => {
    hook(event("TaskCreate", { subject: "A" }, { task: { id: "1" } }));
    assert.equal(hook({ session_id: SESSION, hook_event_name: "SessionEnd", reason: "exit" }).status, 0);
    assert.equal(existsSync(goalFile()), false);
  });

  test("exits 0 with no output on garbage, unsafe ids and other tools", () => {
    for (const payload of ["not json", "", { ...event("TaskCreate", { subject: "x" }), session_id: "../../evil" }, event("Bash", { command: "ls" })]) {
      const run = hook(payload);
      assert.equal(run.status, 0);
      assert.equal(run.stdout, "");
    }
    assert.equal(existsSync(goalsDir()) && readdirSync(goalsDir()).length > 0, false);
    assert.equal(existsSync(join(home, "evil.json")), false);
  });

  test("removes goal files untouched for a week", () => {
    mkdirSync(goalsDir(), { recursive: true });
    const old = join(goalsDir(), "old-session.json");
    writeFileSync(old, "{}");
    const weekAgo = (Date.now() - 8 * 24 * 3600e3) / 1000;
    utimesSync(old, weekAgo, weekAgo);
    hook(event("TaskCreate", { subject: "A" }, { task: { id: "1" } }));
    assert.equal(existsSync(old), false);
    assert.equal(existsSync(goalFile()), true);
  });

  test("a crashed writer's lock is taken over, and old lock folders are cleaned up", () => {
    mkdirSync(goalsDir(), { recursive: true });
    const mine = join(goalsDir(), `${SESSION}.json.lock`);
    const other = join(goalsDir(), "other-session.json.lock");
    mkdirSync(mine);
    mkdirSync(other);
    const old = (Date.now() - 5 * 60e3) / 1000;
    utimesSync(mine, old, old);
    utimesSync(other, old, old);
    const run = hook(event("TaskCreate", { subject: "A" }, { task: { id: "1" } }));
    assert.equal(run.status, 0);
    assert.equal(JSON.parse(readFileSync(goalFile(), "utf8")).tasks.length, 1);
    assert.deepEqual(readdirSync(goalsDir()), [`${SESSION}.json`]);
  });

  test("parallel updates all land (one writer at a time)", async () => {
    for (let i = 1; i <= 6; i++) hook(event("TaskCreate", { subject: `T${i}` }, { task: { id: String(i) } }));
    await Promise.all([1, 2, 3, 4, 5, 6].map((i) => hookAsync(event("TaskUpdate", { taskId: String(i), status: "completed" }))));
    const goal = JSON.parse(readFileSync(goalFile(), "utf8"));
    assert.deepEqual(goal.tasks.map((t) => t.status), Array(6).fill("completed"));
  });
});

describe("setup.mjs", () => {
  const settingsFile = () => join(home, "claude", "settings.json");
  const theirs = { model: "opus", hooks: { PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "node other.cjs" }] }] } };
  const write = (value) => { mkdirSync(join(home, "claude"), { recursive: true }); writeFileSync(settingsFile(), typeof value === "string" ? value : JSON.stringify(value, null, 2)); };
  const read = () => JSON.parse(readFileSync(settingsFile(), "utf8"));
  const backups = () => readdirSync(join(home, "claude")).filter((f) => f.includes("photocard-backup"));

  test("install adds both hooks pointing at the installed script, keeping the rest", () => {
    write(theirs);
    const run = setup("install");
    assert.equal(run.status, 0, run.stderr);
    const out = read();
    assert.equal(out.model, "opus");
    assert.equal(out.hooks.PostToolUse[0].matcher, "Bash");
    const ours = out.hooks.PostToolUse[1].hooks[0].command;
    assert.equal(ours, `node '${join(home, "app", "mods", "photocard", "hook", "photocard-goal.mjs").replace(/\\/g, "/")}'`);
    assert.deepEqual(JSON.parse(readFileSync(join(home, "app", "photocard", "hook.json"), "utf8")), { settings: settingsFile() },
      "the panel learns where Claude Code's settings are (it can't read CLAUDE_CONFIG_DIR)");
    assert.equal(out.hooks.SessionEnd[0].hooks[0].command, ours);
    assert.equal(backups().length, 1);
    assert.match(setup("status").stdout, /^connected$/m);
  });

  test("install twice changes nothing the second time", () => {
    write(theirs);
    setup("install");
    const before = readFileSync(settingsFile(), "utf8");
    const again = setup("install");
    assert.equal(again.status, 0);
    assert.match(again.stdout, /already/i);
    assert.equal(readFileSync(settingsFile(), "utf8"), before);
    assert.equal(backups().length, 1);
  });

  test("uninstall restores the user's settings", () => {
    write(theirs);
    setup("install");
    assert.equal(setup("uninstall").status, 0);
    assert.deepEqual(read(), theirs);
    assert.match(setup("status").stdout, /^not connected$/m);
    assert.equal(existsSync(join(home, "app", "photocard", "hook.json")), false);
  });

  test("creates settings.json when there is none, and uninstall without hooks is a no-op", () => {
    assert.equal(setup("uninstall").status, 0);
    assert.equal(existsSync(settingsFile()), false);
    assert.equal(setup("install").status, 0);
    assert.equal(read().hooks.SessionEnd.length, 1);
  });

  test("refuses a hooks section it doesn't understand, changing nothing", () => {
    write('{"hooks":"abc"}');
    const run = setup("install");
    assert.equal(run.status, 1);
    assert.match(run.stderr, /unchanged/);
    assert.equal(readFileSync(settingsFile(), "utf8"), '{"hooks":"abc"}');
    assert.equal(backups().length, 0);
  });

  test("a later install with someone else's hook added after ours changes nothing", () => {
    write(theirs);
    setup("install");
    const out = read();
    out.hooks.PostToolUse.push({ matcher: "Edit", hooks: [{ type: "command", command: "echo edit" }] });
    write(out);
    const before = readFileSync(settingsFile(), "utf8");
    assert.match(setup("install").stdout, /already/i);
    assert.equal(readFileSync(settingsFile(), "utf8"), before);
    assert.equal(backups().length, 1);
  });

  test("refuses to touch settings that aren't valid JSON", () => {
    write("{ not json");
    const run = setup("install");
    assert.equal(run.status, 1);
    assert.match(run.stderr, /settings\.json/);
    assert.equal(readFileSync(settingsFile(), "utf8"), "{ not json");
  });

  test("rejects unknown commands", () => {
    assert.equal(setup("explode").status, 2);
  });
});
