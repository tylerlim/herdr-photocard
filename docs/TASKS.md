# Photocard: tasks

## Phase 1: Plan
- [x] Read the herdr-app mod guide and type files (images, timers, motion, fs, sharing)
- [x] PLAN.md (product, architecture, system design, technical notes, risks)
- [x] This task list

## Phase 2: Pure logic, test-first
- [x] Unit tests for `logic.js` (RED)
- [x] `logic.js` passes (GREEN): 32 tests
- [x] Coverage of `logic.js` at 80% or more: 99.5% lines, 94.9% branches

## Phase 3: Mod
- [x] `photos.js` (list, add, remove, open folder, read size)
- [x] `ui.js` (settings store, icons, buttons, gradient frame)
- [x] `panel.js` (card, caption, controls, timer, watch, drop, commands)
- [x] `settings.js` (slideshow, look, card text, photos)
- [x] `main.js`, `mod.json`, sample art

## Phase 4: Package
- [x] `scripts/install.ps1`, `scripts/install.sh`
- [x] README.md, RECIPE.md, LICENSE, preview.png (sample art only)

## Phase 5: Verify
- [x] `npm test` passes
- [x] `herdr-app check` passes on the installed mod
- [x] Screenshots: the panel, settings, and the fill/whole fit at zoom 1.1
  - Found and fixed: `image().size_full()` lays out at zero, so images use pixel sizes
  - Found and fixed: Herdr's built-in layouts are read-only, so the installer duplicates the layout first
- [x] Code review; fix CRITICAL and HIGH findings
  - HIGH: Windows copy went through `cmd /c copy`, so names with `&`, `^` or `%` could run commands. Now a PowerShell literal
  - Previous with 2 photos slid the wrong way. Slideshow state moved to `slideshow.js` with 14 tests
  - Linked mod folders are removed safely, the installer asks before copying a layout, adds are serialized,
    a folder change no longer flashes the photo, and folder watches restart
- [x] Second review of the follow-up changes
  - Uninstallers: never report success while a layout still needs the mod, write through a temporary file,
    keep every backup, and refuse PowerShell date rewrites (tested on PowerShell 5.1, PowerShell 7 and sh)
  - The block rename only touches Herdr's generated ids that nothing else refers to; hide uses the real id
  - Installs swap folders with two renames; adds pick a name that is verified free

## Phase 5b: Requests during the build
- [x] Uninstall: `scripts/uninstall.ps1` and `uninstall.sh` remove the block from your own layouts (with a backup),
      then the mod; photos only with `-RemovePhotos`
- [x] Hide or show the panel: a header button, **Settings › Panel › Hide panel**, the palette entry
      *Photocard: show or hide panel*, and `layout.toggle:photocard` for keys (the block is renamed to `photocard`)
- [x] No "LILAC" on the card: the card text is empty by default

## Phase 6: Ship
- [x] `git init`, first commit
- [x] Push to `tylerlim/herdr-photocard` (private), with topics, issues on, wiki and projects off, and CI passing
- [x] Open-source files: LICENSE, CONTRIBUTING, SECURITY, CHANGELOG, issue and PR templates, test workflow
- [x] v0.1.0 created as a draft release
- [ ] Owner reviews the repo, then makes it public and publishes the v0.1.0 draft (herdr.dev/mods lists it within the hour)

# Session goal card (0.2.0, branch `feat/session-goal`)

See [SESSION_GOAL_PLAN.md](SESSION_GOAL_PLAN.md).

## Phase A: Plan
- [x] Research: Claude Code task tools and hooks (docs plus your own transcripts), Herdr `panes()` / `agents()` / theme colors
- [x] GitHub prior art (after the build): claude-plugin-fizzy (a hook on the task tool, like ours) and cc-todos (matches by folder, like ours). claude-code-todo-fix showed newer models need `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`, now documented
- [x] SESSION_GOAL_PLAN.md and this task list, committed before any code

## Phase B: Hook side, test-first
- [x] Tests for `hook/goal-state.mjs` (RED), then the code (GREEN)
- [x] Tests for `hook/claude-settings.mjs` (RED), then the code (GREEN)
- [x] `hook/photocard-goal.mjs` and `hook/setup.mjs`, with integration tests in temporary folders

## Phase C: Panel side, test-first
- [x] Tests for `session.js` and the new settings (RED), then the code (GREEN)
- [x] `goalcard.js`, room for it in `panel.js`, watching goal files, the minute refresh
- [x] Settings: SESSION GOAL section (show, cheer points, hook status)

## Phase D: Install and docs
- [x] Installers: the opt-in hook question and flags; uninstallers remove the hook first
- [x] README, RECIPE, CHANGELOG 0.2.0
- [ ] preview.png with the goal card (a demo pane and sample tasks; needs your screen for a minute, so later)

## Phase E: Verify and save
- [x] Coverage of 80% or more; `herdr-app check`; live tests in the app
- [x] Code review agent; fix CRITICAL and HIGH findings (2 HIGH, 6 MEDIUM and most LOW fixed)
- [x] `/verify`, commit, push the branch (the repo stays private)
- [ ] Ask before adding the hook to the real `~/.claude/settings.json`
