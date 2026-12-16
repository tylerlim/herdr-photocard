# Session goal card: plan

Branch `feat/session-goal`, target release 0.2.0.

## Product

A **Session Goal** card under the photocard. It shows what the agent you are looking at
is doing:
- the session's title
- a live status chip: Working · 75%, Needs you, Done or Idle
- its task checklist, with done ✓, in progress ⚡ and to-do ☐
- "3/4 tasks complete" with a progress bar
- an optional "Goal bonus: +150 cheer points" line

The design comes from the IU Lilac mockup, the red box under the card.

| Part | Source | Works for |
|---|---|---|
| Title, status chip, time in state | Herdr: `panes()` / `agents()` (live) | Every agent Herdr detects (Claude Code, Codex, pi, …) |
| Checklist, progress, % | A goal file written by a Claude Code hook | Claude Code. Others can write the same file |

**Not in scope:**
- editing tasks from the panel
- sessions on other machines
- agents other than Claude Code writing goal files (the format is documented so they can)

## Facts this rests on

These were checked on 2026-12-16 against Claude Code 2.1.348 docs, the user's own
transcripts, and herdr-app 0.1.21 types.

**Claude Code's task tools**
- Since v2.1.268 the checklist uses `TaskCreate` / `TaskUpdate`. `TodoWrite` is used when
  `CLAUDE_CODE_ENABLE_TASKS=0`.
- `TaskCreate` input: `{subject, description, activeForm?}`. Its result is
  `{task: {id, subject, …}}` (seen in transcripts). The text result is
  "Task #1 created successfully: …".
- `TaskUpdate` input is partial: `{taskId, status?, subject?, activeForm?, …}`. Status is
  one of pending, in_progress, completed or deleted.
- `TodoWrite` input: `{todos: [{content, status, activeForm}]}`, the whole list.
- Claude Code repairs near-miss keys before running a tool (`id` / `task_id` to `taskId`,
  `active_form` to `activeForm`). Read inputs defensively.
- Task lists aren't reliably on disk. `~/.claude/tasks/` was empty after a session that
  used them.
- Only 1 of the user's 123 recent sessions used task tools. **The card must look complete
  without a checklist.**
- *Found later (GitHub search, confirmed in Claude Code's changelog):* since 2.1.268 the
  task tools are offered only on Claude 3.x, Opus 4.0–4.7, Sonnet 4.0–4.6 and Haiku 4.5.
  On newer models, such as the user's Opus 5.5, they need `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`.
  That is why task lists were so rare.

**Claude Code hooks**
- A `PostToolUse` hook with `"matcher": "TaskCreate|TaskUpdate|TodoWrite"` (exact names)
  receives `session_id`, `cwd`, `tool_name`, `tool_input` and `tool_response` on stdin.
- Exit 0 with no stdout changes nothing in the session.
- `SessionEnd` exists and has a 1.5 s budget.
- Settings edits are picked up by running sessions.
- The user already has Node-based hooks (`node "C:/…"`), so a Node hook fits.

**Herdr**
- `panes()` lists every pane with `cwd`, `title`, `name`, `status`, `app`, `program` and
  `focused`. It is live.
- `agents()` adds `seq` (recency) and `since` (when the state changed).
- `theme()` has `working`, `blocked`, `done` and `idle` colors.
- A mod reads anywhere in the home folder but writes only under `~/.config/herdr-app`, so
  the mod can't edit `~/.claude/settings.json` itself. The installer does that.

## Architecture

```
Claude Code ──PostToolUse(TaskCreate|TaskUpdate|TodoWrite)──▶ node photocard-goal.mjs
            ──SessionEnd──────────────────────────────────▶   (stdin JSON, exit 0, silent)
                                                                     │ atomic write / delete
                                                                     ▼
                          ~/.config/herdr-app/photocard/goals/<session_id>.json
                                                                     │ watchFolder
Herdr panes()/agents() (live) ──────────────────────────────▶ Panel ─▶ Session goal card
```

**Files, all in the mod:**

| File | Role |
|---|---|
| `hook/goal-state.mjs` | Pure: apply one hook event to a goal (`applyTaskEvent`), plus session-id checks |
| `hook/photocard-goal.mjs` | The hook. Reads stdin, updates or deletes the goal file atomically, prunes files older than 7 days, always exits 0 with no output |
| `hook/claude-settings.mjs` | Pure: add or remove Photocard's hook entries in a Claude Code settings object, leaving every other hook alone |
| `hook/setup.mjs` | CLI used by the installers (`install`, `uninstall`, `status`). It edits `~/.claude/settings.json` (or `$CLAUDE_CONFIG_DIR/settings.json`) with a backup and an atomic write |
| `session.js` | Pure: pick the agent pane, pick its goal by folder, summarize progress, choose visible tasks, labels, card height |
| `goalcard.js` | The card's view |
| `panel.js` | Loads and watches goal files, reserves room for the card, refreshes the "12m" label once a minute |
| `settings.js` | New SESSION GOAL section: Show on/off, Cheer points on/off, and whether the hook is connected |

`.mjs` keeps the hook files ES modules under Node whatever `package.json` says, and the
mod never imports them.

## The goal file (version 1)

```json
{
  "version": 1,
  "session": "5d2c…",
  "cwd": "C:\\Users\\me\\src\\app",
  "app": "claude-code",
  "updated": 1765890000000,
  "tasks": [
    { "id": "1", "text": "Setup iu-lilac theme config", "active": "Setting up the theme", "status": "completed" }
  ]
}
```

- `status` is one of `pending`, `in_progress` or `completed`. A deleted task is removed.
- The file name is the session id, which must match `^[A-Za-z0-9_-]{1,128}$`. Otherwise
  nothing is written, so no path can be injected.
- Other agents can write the same file to show up on the card.

## Matching a goal to the agent you are looking at

1. **Agent pane:** the focused pane if it has an agent status. Otherwise the agent that
   changed most recently (`agents()` with the highest `seq`), joined to its pane for `cwd`.
2. **Goal:** the newest goal file that meets all of these:
   - Its normalized `root` (first folder) or `cwd` equals the pane's folder.
   - It comes from the same kind of agent.
   - It was updated within 24 h, or within 30 min if every task is done.

   Paths are compared with `/` separators, no trailing slash, and case ignored on
   Windows. A parent folder never matches. (Changed after code review.)
3. **Title:** the pane's name if you renamed it, else the terminal title with spinner or
   status glyphs stripped.

## The card (top to bottom)

1. **Header:** a target icon, "Session Goal", and a sparkle on the right.
2. **Status chip:**
   - a status dot in the theme's working, blocked, done or idle color
   - Working, Needs you, Done or Idle
   - "· 75%" when there are tasks
   - "· 12m" time in state when there are none
3. **Title:** bold, at most 2 lines.
4. **Checklist:** at most 4 rows, always including the task in progress. "+N more" when
   cut. Each row starts with one of these:
   - ✓ box: done
   - ⚡ plus "In progress…": in progress
   - empty box: to do
5. **Footer:** "3/4 tasks complete" with a star, and a progress bar that animates its width.
6. **Optional:** "Goal bonus: +150 cheer points" (50 per finished task), off by default.

**Without a checklist:** the header, chip and title, plus a one-line hint:
- If the hook is connected: "Tasks appear here when Claude makes a plan."
- If not: "Connect Claude Code's tasks: run the installer with -GoalHook."

**Without an agent:** "Focus an agent's pane to see its session."

**Space:** the card reserves its height before the photo card is sized, and the photo
shrinks to fit. The card hides itself when the panel is shorter than about 560 px.

## Settings

Two new settings:
- `goal`: on or off, default **on**
- `cheer`: on or off, default **off**

The settings page shows whether the hook is connected. It reads `~/.claude/settings.json`;
it never writes it.

## Installing the hook

The hook is opt-in:
- **Installer:** after installing the mod, it asks "Show Claude Code's task list on the
  card? This adds a hook to ~/.claude/settings.json [y/N]". The flags `-GoalHook` /
  `-NoGoalHook` (`--goal-hook` / `--no-goal-hook`) answer in advance.
- **Non-interactive runs:** no hook unless the flag is given.
- **Node:** required for the hook, version 18 or newer. Without Node, the hook is skipped
  with a message, and the card still shows live status.
- **Entries added:**
  - `PostToolUse` with matcher `TaskCreate|TaskUpdate|TodoWrite`, running
    `node "<app home>/mods/photocard/hook/photocard-goal.mjs"`, timeout 10
  - `SessionEnd` running the same command, timeout 2
  - Both are found again by the script name, so running the installer again doesn't add
    duplicates.
- **Uninstaller:** it removes exactly those entries, keeps a backup of the settings file,
  and leaves the user's other hooks alone.
- **Before uninstalling:** if the uninstaller can't remove the hook (no Node), it says what
  to delete. The mod folder isn't deleted while the hook still points into it.

## Risks

| Risk | Answer |
|---|---|
| Task tool payloads change | Read defensively. Fall back to the "Task #N" text result. Use the next free id when the result has none |
| A hook slows or blocks Claude | Tiny script with no network, always exit 0, no stdout, timeout 10 s |
| Several sessions in one folder | The newest goal file wins |
| Settings file edits clobber the user's config | Pure, tested edit; unchanged keys stay; backup plus atomic write; skip when the JSON is invalid |
| Card crowds the photo | Fixed height reservation, max 4 rows, hide on short panels, off switch |
| Private info in previews | Previews use a renamed demo pane and sample tasks, never real session titles |

## Test plan

**Unit tests (node:test)**
- `goal-state.mjs`:
  - create with an id from the result, from text, or the next id
  - update status and subject
  - delete
  - `TodoWrite` replaces the list
  - unknown tools are ignored
  - the input is never mutated
  - bad session ids are rejected
- `claude-settings.mjs`:
  - adds both hooks once
  - keeps other hooks
  - removes only its own
  - handles missing `hooks`
- `session.js`:
  - agent pick (focused, then most recent)
  - goal pick (folder, age, newest)
  - summary
  - visible window around the task in progress
  - title cleaning, labels, card height
- `normalizeSettings` with the `goal` and `cheer` fields

**Integration tests (node:test, temporary folders)**
- Run the hook with stdin payloads: creates, updates and deletes the goal file, and stays
  silent on garbage.
- Run `setup.mjs install` / `uninstall` / `status` against a temporary
  `CLAUDE_CONFIG_DIR`.

**Live tests in herdr-app**
- With a sample goal file for the focused pane's folder, the card shows the checklist.
- Piping sample hook payloads into the real hook updates the card live.
- Without a goal file, the card shows live status only.
- Turning the switch off hides it.
- `herdr-app check` passes.

**Review:** a code review agent on the branch, then `/verify`, then commit and push the
branch. The user's real `~/.claude/settings.json` is changed only after they say yes.
