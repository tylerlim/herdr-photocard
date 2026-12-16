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

function createFixture({ layout = "main", running = true, cloneExit = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "photocard-install-"));
  mkdirSync(join(dir, "app", "mods"), { recursive: true });
  mkdirSync(join(dir, "app", "layouts"), { recursive: true });
  mkdirSync(join(dir, "bin"), { recursive: true });

  const logFile = join(dir, "herdr.log");
  const script = join(dir, "mock-herdr.mjs");
  writeFileSync(script, `
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(args) + "\\n");
if (args[0] === "status") {
  if (!${JSON.stringify(running)}) process.exit(1);
  console.log(JSON.stringify({ layout: ${JSON.stringify(layout)} }, null, 2));
} else if (args[0] === "do" && args[1] === "layout.clone") {
  if (${cloneExit} !== 0) { console.log(JSON.stringify({ error: "clone failed" })); process.exit(${cloneExit}); }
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

  return { dir, run, calls, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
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
      assert.equal(fx.calls().some((c) => c[0] === "do" && c[1] === "layout.clone"), false);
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

  test("clones a built-in layout when copy flag is passed on a re-install", async () => {
    const fx = createFixture({ layout: "main" });
    try {
      // Simulate an earlier non-interactive install that left mods/photocard on disk without docking.
      assert.equal((await fx.run([noGoalFlag])).status, 0);
      assert.equal(fx.calls().some((c) => c[1] === "layout.clone"), false);

      const retry = await fx.run([copyFlag, noGoalFlag]);
      assert.equal(retry.status, 0, retry.combined);
      assert.match(retry.combined, /Switched to your own copy of the 'main' layout/);
      assert.equal(fx.calls().some((c) => c[0] === "do" && c[1] === "layout.clone"), true);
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
      assert.equal(fx.calls().some((c) => c[1] === "layout.clone"), false);
    } finally {
      fx.cleanup();
    }
  });
});
