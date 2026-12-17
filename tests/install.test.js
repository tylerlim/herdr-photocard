import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const WINDOWS = process.platform === "win32";
const INSTALL_PS1 = fileURLToPath(new URL("../scripts/install.ps1", import.meta.url));
const INSTALL_SH = fileURLToPath(new URL("../scripts/install.sh", import.meta.url));

// The shape of Herdr's own layouts: main is a row, Terminals has no row, Herdr 98 has one inside.
const BUILT_IN_LAYOUTS = {
  main: {
    id: "root", type: "row", children: [
      { id: "sidebar", type: "column", size: { px: 268 }, children: [] },
      { id: "work", type: "column", children: [] },
    ],
  },
  terminals: {
    id: "root", type: "column", children: [
      { id: "tabs", type: "block", content: { mod: "terminals-bar" } },
      { id: "main", type: "block", content: { tab: "active" } },
    ],
  },
  win98: {
    id: "root", type: "column", children: [
      { id: "screen", type: "row", children: [
        { id: "desktop", type: "block", size: { px: 120 }, content: { mod: "win98" } },
        { id: "main", type: "block" },
      ] },
      { id: "taskbar", type: "block", content: { mod: "win98" } },
    ],
  },
};
const PANEL_BLOCK = { id: "photocard", type: "block", content: { mod: "photocard" }, size: { px: 300 } };

function createFixture({ layout = "main", running = true, cloneExit = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "photocard-install-"));
  mkdirSync(join(dir, "app", "mods"), { recursive: true });
  mkdirSync(join(dir, "app", "layouts"), { recursive: true });
  mkdirSync(join(dir, "bin"), { recursive: true });

  const logFile = join(dir, "herdr.log");
  const shownFile = join(dir, "shown-layout");
  const script = join(dir, "mock-herdr.mjs");
  writeFileSync(script, `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const shownFile = ${JSON.stringify(shownFile)};
const shown = () => existsSync(shownFile) ? readFileSync(shownFile, "utf8") : ${JSON.stringify(layout)};
appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(args) + "\\n");
if (args[0] === "status") {
  if (!${JSON.stringify(running)}) process.exit(1);
  console.log(JSON.stringify({ layout: shown() }, null, 2));
} else if (args[0] === "do" && args[1] === "layout.clone") {
  if (${cloneExit} !== 0) { console.log(JSON.stringify({ error: "clone failed" })); process.exit(${cloneExit}); }
  // Like Herdr: write the copy as <name>-copy, then show it.
  const name = /"name"\\s*:\\s*"([^"]+)"/.exec(args[2] ?? "")?.[1];
  const copy = name + "-copy";
  const layouts = ${JSON.stringify(BUILT_IN_LAYOUTS)};
  writeFileSync(join(${JSON.stringify(join(dir, "app", "layouts"))}, copy + ".json"), JSON.stringify(layouts[name], null, 2));
  writeFileSync(shownFile, copy);
  console.log(JSON.stringify({ ok: true }));
} else if (args[0] === "check") {
  console.log("check passed: " + (args[1] ?? ""));
}
`);
  if (WINDOWS) {
    // Pass %* through to node so Start-Process can run herdr-app from PATH.
    writeFileSync(join(dir, "bin", "herdr-app.cmd"), `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`);
  } else {
    const bin = join(dir, "bin", "herdr-app");
    writeFileSync(bin, `#!/usr/bin/env sh\nexec "${process.execPath}" "${script}" "$@"\n`);
    chmodSync(bin, 0o755);
  }

  const env = { ...process.env, HERDR_APP_HOME: join(dir, "app"), CLAUDE_CONFIG_DIR: join(dir, "claude") };
  // Windows env keys can be "Path" or "PATH"; replace the existing key so our mock wins.
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === "path") ?? "PATH";
  env[pathKey] = `${join(dir, "bin")}${delimiter}${env[pathKey] ?? ""}`;

  const run = (args = []) => new Promise((resolve, reject) => {
    const cmd = WINDOWS ? "powershell" : "sh";
    const argv = WINDOWS ? ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", INSTALL_PS1, ...args] : [INSTALL_SH, ...args];
    const child = spawn(cmd, argv, { env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr, combined: `${stdout}\n${stderr}` }));
    child.stdin.end();
  });

  const calls = () => existsSync(logFile)
    ? readFileSync(logFile, "utf8").trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line))
    : [];

  const readLayout = (name) =>
    JSON.parse(readFileSync(join(dir, "app", "layouts", `${name}.json`), "utf8").replace(/^﻿/, ""));
  const cloned = () => calls().some((c) => c[0] === "do" && c[1] === "layout.clone");

  return { dir, run, calls, cloned, readLayout, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

const copyFlag = WINDOWS ? "-CopyLayout" : "--copy-layout";
const noGoalFlag = WINDOWS ? "-NoGoalHook" : "--no-goal-hook";

describe(WINDOWS ? "scripts/install.ps1" : "scripts/install.sh", { concurrency: true }, () => {
  test("warns on a built-in layout when non-interactive, on both first install and re-install", async () => {
    const fx = createFixture({ layout: "main" });
    try {
      const first = await fx.run([noGoalFlag]);
      assert.equal(first.status, 0, first.combined);
      assert.match(first.combined, /built-in 'main' layout/i);
      assert.ok(first.combined.includes(copyFlag), `expected ${copyFlag} hint in:\n${first.combined}`);
      assert.equal(fx.cloned(), false);
      assert.equal(existsSync(join(fx.dir, "app", "mods", "photocard", "mod.json")), true);

      // Re-running while still on 'main' and still not in any personal layout must keep warning.
      const second = await fx.run([noGoalFlag]);
      assert.equal(second.status, 0, second.combined);
      assert.match(second.combined, /built-in 'main' layout/i);
      assert.ok(second.combined.includes(copyFlag), `expected ${copyFlag} hint on re-run in:\n${second.combined}`);
    } finally {
      fx.cleanup();
    }
  });

  test("re-install with the copy flag adds the panel to the copy, since Herdr won't dock a mod it has seen", async () => {
    const fx = createFixture({ layout: "main" });
    try {
      // An earlier non-interactive install left mods/photocard on disk without docking it.
      assert.equal((await fx.run([noGoalFlag])).status, 0);
      assert.equal(fx.cloned(), false);

      const retry = await fx.run([copyFlag, noGoalFlag]);
      assert.equal(retry.status, 0, retry.combined);
      assert.match(retry.combined, /Switched to your own copy of the 'main' layout/);
      assert.match(retry.combined, /Added the panel to your 'main-copy' layout/);
      const copy = fx.readLayout("main-copy");
      assert.deepEqual(copy.children.map((c) => c.id), ["sidebar", "work", "photocard"]);
      assert.deepEqual(copy.children[2], PANEL_BLOCK);
    } finally {
      fx.cleanup();
    }
  });

  test("first install with the copy flag leaves docking to Herdr", async () => {
    const fx = createFixture({ layout: "main" });
    try {
      const run = await fx.run([copyFlag, noGoalFlag]);
      assert.equal(run.status, 0, run.combined);
      assert.equal(fx.cloned(), true);
      assert.doesNotMatch(run.combined, /Added the panel/);
      assert.equal(JSON.stringify(fx.readLayout("main-copy")).includes("photocard"), false);
    } finally {
      fx.cleanup();
    }
  });

  test("adds the panel when Herdr's seen list names Photocard even though its folder is gone", async () => {
    const fx = createFixture({ layout: "main" });
    try {
      writeFileSync(join(fx.dir, "app", "seen.json"), JSON.stringify(["agents", "photocard", "tabs"]));
      const run = await fx.run([copyFlag, noGoalFlag]);
      assert.equal(run.status, 0, run.combined);
      assert.deepEqual(fx.readLayout("main-copy").children.at(-1), PANEL_BLOCK);
    } finally {
      fx.cleanup();
    }
  });

  test("puts the panel in the outermost row of a copied Herdr 98 layout", async () => {
    const fx = createFixture({ layout: "win98" });
    try {
      assert.equal((await fx.run([noGoalFlag])).status, 0);
      const retry = await fx.run([copyFlag, noGoalFlag]);
      assert.equal(retry.status, 0, retry.combined);
      const copy = fx.readLayout("win98-copy");
      assert.deepEqual(copy.children.map((c) => c.id), ["screen", "taskbar"]);
      assert.deepEqual(copy.children[0].children.map((c) => c.id), ["desktop", "main", "photocard"]);
    } finally {
      fx.cleanup();
    }
  });

  test("explains the block to add by hand when the copy has no row", async () => {
    const fx = createFixture({ layout: "terminals" });
    try {
      assert.equal((await fx.run([noGoalFlag])).status, 0);
      const retry = await fx.run([copyFlag, noGoalFlag]);
      assert.equal(retry.status, 0, retry.combined);
      assert.match(retry.combined, /Couldn't add the panel to your 'terminals-copy' layout/);
      assert.ok(retry.combined.includes('"mod": "photocard"'), retry.combined);
      assert.equal(JSON.stringify(fx.readLayout("terminals-copy")).includes("photocard"), false);
    } finally {
      fx.cleanup();
    }
  });

  test("doesn't copy the layout again once Photocard is docked, even with the copy flag", async () => {
    const fx = createFixture({ layout: "main" });
    try {
      writeFileSync(join(fx.dir, "app", "layouts", "main-copy.json"), JSON.stringify({
        id: "root", type: "row", children: [PANEL_BLOCK],
      }));

      const run = await fx.run([copyFlag, noGoalFlag]);
      assert.equal(run.status, 0, run.combined);
      assert.doesNotMatch(run.combined, /Switched to your own copy/);
      assert.equal(fx.cloned(), false);
      assert.equal(fx.calls().some((c) => c[0] === "status"), false);
    } finally {
      fx.cleanup();
    }
  });

  test("skips the built-in layout check once Photocard is already in a personal layout", async () => {
    const fx = createFixture({ layout: "main" });
    try {
      writeFileSync(join(fx.dir, "app", "layouts", "main-copy.json"), JSON.stringify({
        id: "root",
        children: [{ id: "photocard", type: "block", content: { mod: "photocard" } }],
      }));

      const run = await fx.run([noGoalFlag]);
      assert.equal(run.status, 0, run.combined);
      assert.doesNotMatch(run.combined, /built-in 'main' layout/i);
      assert.equal(fx.calls().some((c) => c[0] === "status"), false);
    } finally {
      fx.cleanup();
    }
  });

  test("ignores backup layout files when checking whether Photocard is docked", async () => {
    const fx = createFixture({ layout: "main" });
    try {
      writeFileSync(join(fx.dir, "app", "layouts", "main-copy.json.old-photocard"), JSON.stringify({
        content: { mod: "photocard" },
      }));

      const run = await fx.run([noGoalFlag]);
      assert.equal(run.status, 0, run.combined);
      assert.match(run.combined, /built-in 'main' layout/i);
    } finally {
      fx.cleanup();
    }
  });

  test("warns when Herdr isn't running and Photocard isn't docked yet", async () => {
    const fx = createFixture({ running: false });
    try {
      const run = await fx.run([noGoalFlag]);
      assert.equal(run.status, 0, run.combined);
      assert.match(run.combined, /Herdr isn't running/i);
      assert.equal(existsSync(join(fx.dir, "app", "mods", "photocard", "mod.json")), true);
    } finally {
      fx.cleanup();
    }
  });

  test("installs quietly without cloning when Herdr is already on a personal layout", async () => {
    const fx = createFixture({ layout: "main-copy" });
    try {
      const run = await fx.run([noGoalFlag]);
      assert.equal(run.status, 0, run.combined);
      assert.doesNotMatch(run.combined, /built-in/i);
      assert.equal(fx.cloned(), false);
    } finally {
      fx.cleanup();
    }
  });
});
