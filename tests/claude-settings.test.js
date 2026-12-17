import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { hasGoalHooks, hookCommand, withGoalHooks, withoutGoalHooks, TOOL_MATCHER } from "../mods/photocard/hook/claude-settings.mjs";

const SCRIPT = "C:\\Users\\me\\.config\\herdr-app\\mods\\photocard\\hook\\photocard-goal.mjs";
const CMD = hookCommand(SCRIPT);
const theirs = {
  model: "opus",
  hooks: {
    PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "node \"C:/hooks/gitnexus-hook.cjs\"" }] }],
    SessionStart: [{ hooks: [{ type: "command", command: "npx buddy-reroll --apply-hook" }] }],
  },
};

describe("hookCommand", () => {
  test("runs the script with node, forward slashes, single-quoted so no shell expands it", () => {
    assert.equal(CMD, "node 'C:/Users/me/.config/herdr-app/mods/photocard/hook/photocard-goal.mjs'");
    assert.equal(hookCommand("/home/o'brien/photocard-goal.mjs"), "node \"/home/o'brien/photocard-goal.mjs\"");
  });
});

describe("withGoalHooks", () => {
  test("adds a PostToolUse and a SessionEnd hook, keeping everything else", () => {
    const out = withGoalHooks(theirs, CMD);
    assert.equal(out.model, "opus");
    assert.deepEqual(out.hooks.PostToolUse[0], theirs.hooks.PostToolUse[0]);
    assert.deepEqual(out.hooks.PostToolUse[1], { matcher: TOOL_MATCHER, hooks: [{ type: "command", command: CMD, timeout: 10 }] });
    assert.deepEqual(out.hooks.SessionEnd, [{ hooks: [{ type: "command", command: CMD, timeout: 1 }] }]);
    assert.deepEqual(out.hooks.SessionStart, theirs.hooks.SessionStart);
    assert.equal(TOOL_MATCHER, "TaskCreate|TaskUpdate|TodoWrite");
  });

  test("is idempotent and never mutates its input", () => {
    const snapshot = JSON.stringify(theirs);
    const once = withGoalHooks(theirs, CMD);
    assert.deepEqual(withGoalHooks(once, CMD), once);
    assert.equal(JSON.stringify(theirs), snapshot);
  });

  test("works without a hooks section, and replaces an older path", () => {
    const out = withGoalHooks({}, CMD);
    assert.equal(hasGoalHooks(out), true);
    const moved = withGoalHooks(out, "node 'D:/elsewhere/photocard-goal.mjs'");
    assert.equal(moved.hooks.PostToolUse.length, 1);
    assert.match(moved.hooks.PostToolUse[0].hooks[0].command, /D:\/elsewhere/);
  });

  test("an existing install stays where it is: same object when nothing changes, updated in place otherwise", () => {
    const later = withGoalHooks(theirs, CMD);
    const withMore = { ...later, hooks: { ...later.hooks, PostToolUse: [...later.hooks.PostToolUse, { matcher: "Edit", hooks: [{ type: "command", command: "echo edit" }] }] } };
    assert.equal(withGoalHooks(withMore, CMD), withMore);
    const moved = withGoalHooks(withMore, "node 'D:/x/photocard-goal.mjs'");
    assert.deepEqual(moved.hooks.PostToolUse.map((g) => g.matcher), ["Bash", TOOL_MATCHER, "Edit"]);
    assert.match(moved.hooks.SessionEnd[0].hooks[0].command, /D:\/x/);
  });

  test("refuses hooks sections it doesn't understand instead of rewriting them", () => {
    for (const odd of [{ hooks: "abc" }, { hooks: [] }, { hooks: { PostToolUse: {} } }, { hooks: { SessionEnd: "x" } }, []]) {
      assert.throws(() => withGoalHooks(odd, CMD), /unexpected shape/, JSON.stringify(odd));
    }
  });
});

describe("withoutGoalHooks", () => {
  test("removes only Photocard's hooks and empty leftovers", () => {
    const out = withoutGoalHooks(withGoalHooks(theirs, CMD));
    assert.deepEqual(out, theirs);
  });

  test("keeps the order of the user's keys", () => {
    const middle = { model: "opus", hooks: theirs.hooks, tui: "fullscreen" };
    const round = withoutGoalHooks(withGoalHooks(middle, CMD));
    assert.deepEqual(Object.keys(withGoalHooks(middle, CMD)), ["model", "hooks", "tui"]);
    assert.deepEqual(Object.keys(round), ["model", "hooks", "tui"]);
    assert.equal(JSON.stringify(round), JSON.stringify(middle));
  });

  test("drops the hooks section if Photocard's were the only ones", () => {
    assert.deepEqual(withoutGoalHooks(withGoalHooks({ model: "x" }, CMD)), { model: "x" });
  });

  test("keeps someone else's handler that shares a matcher group with ours", () => {
    const shared = { hooks: { SessionEnd: [{ hooks: [{ type: "command", command: CMD }, { type: "command", command: "echo bye" }] }] } };
    assert.deepEqual(withoutGoalHooks(shared), { hooks: { SessionEnd: [{ hooks: [{ type: "command", command: "echo bye" }] }] } });
  });

  test("leaves settings without Photocard's hooks as they are", () => {
    assert.deepEqual(withoutGoalHooks(theirs), theirs);
    assert.deepEqual(withoutGoalHooks({}), {});
    const odd = { hooks: "abc" };
    assert.equal(withoutGoalHooks(odd), odd);
  });
});

describe("hasGoalHooks", () => {
  test("true only with all of the hooks", () => {
    assert.equal(hasGoalHooks(theirs), false);
    assert.equal(hasGoalHooks(withGoalHooks(theirs, CMD)), true);
    const half = withGoalHooks(theirs, CMD);
    delete half.hooks.SessionEnd;
    assert.equal(hasGoalHooks(half), false);
    assert.equal(hasGoalHooks(null), false);
  });
});
