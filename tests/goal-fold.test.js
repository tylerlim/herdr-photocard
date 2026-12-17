import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { GOAL_ROWS, goalCardHeight, listLayout } from "../mods/photocard/session.js";

const items = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1) }));
const shut = (all, max) => ({ rows: all.slice(0, max), more: Math.max(0, all.length - max) });

describe("listLayout", () => {
  test("shut with hidden rows: the window, and a +N more row to open it", () => {
    const all = items(10);
    assert.deepEqual(listLayout({ all, shut: shut(all, 3) }), { rows: all.slice(0, 3), more: 7, open: false, toggle: true, slots: 3, folded: false });
  });

  test("open: every row, in a box at most openMax rows high, and a Show less row", () => {
    const all = items(10);
    const view = listLayout({ all, shut: shut(all, 3), open: true, openMax: 7 });
    assert.deepEqual(view, { rows: all, more: 0, open: true, toggle: true, slots: 7, folded: false });
    assert.equal(listLayout({ all: items(5), shut: shut(items(5), 3), open: true, openMax: 7 }).slots, 5, "a short list needs no scrolling");
  });

  test("nothing hidden: no toggle row, and open has nothing to add", () => {
    const all = items(2);
    for (const open of [false, true]) {
      assert.deepEqual(listLayout({ all, shut: shut(all, 3), open, openMax: 7 }), { rows: all, more: 0, open: false, toggle: false, slots: 2, folded: false });
    }
  });

  test("folded: no rows and no toggle, whether open or not", () => {
    const all = items(10);
    for (const open of [false, true]) {
      assert.deepEqual(listLayout({ all, shut: shut(all, 3), open, openMax: 7, folded: true }), { rows: [], more: 0, open: false, toggle: false, slots: 0, folded: true });
    }
  });

  test("keeps the shut view's other fields, such as the running count", () => {
    const all = items(4);
    assert.equal(listLayout({ all, shut: { ...shut(all, 1), running: 2 }, open: true, openMax: 4 }).running, 2);
    assert.equal(listLayout({ all, shut: { ...shut(all, 1), running: 2 }, folded: true }).running, 2);
  });
});

describe("goalCardHeight when a section is folded", () => {
  const r = GOAL_ROWS;
  const list = (n) => n * r.task + (n - 1) * r.taskGap;
  const height = (rows) => r.pad * 2 + rows.reduce((a, b) => a + b, 0) + r.gap * (rows.length - 1);
  const top = [r.header, r.chip, r.title];

  test("folded tasks keep the progress footer (and cheer)", () => {
    assert.equal(goalCardHeight({ agent: true, tasksFolded: true }), height([...top, r.footer]));
    assert.equal(goalCardHeight({ agent: true, tasksFolded: true, cheer: true }), height([...top, r.footer, r.cheer]));
  });

  test("folded sub-agents keep their heading", () => {
    assert.equal(goalCardHeight({ agent: true, tasks: 2, subagentsFolded: true }), height([...top, list(2), r.footer, r.subHead]));
    assert.equal(goalCardHeight({ agent: true, subagentsFolded: true }), height([...top, r.subHead]));
  });

  test("both folded", () => {
    assert.equal(goalCardHeight({ agent: true, tasksFolded: true, subagentsFolded: true }), height([...top, r.footer, r.subHead]));
  });
});
