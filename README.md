# Photocard for Herdr

A photo gallery panel for the [Herdr](https://herdr.dev) desktop app. It shows a framed
"photocard" on the right side of your window and changes the photo on its own, with a
slide or fade animation. Under the photo, a **Session goal card** follows the agent
you're looking at: its live status, and for Claude Code its task list, progress and
sub-agents.

![Photocard: the panel with its Session goal card (tasks and sub-agents), next to the settings page](preview.png)

- **Your photos:** drop images on the panel, use **Add photos…** in settings, or show a
  folder you already keep.
- **A slideshow:** every 5 s, 30 s, 1 min or 5 min, or off. Photos go in order or shuffled.
- **A settings page:** the gear on the panel. Changes save as you make them.
- **A Session goal card:** under the photo, the agent you're looking at and its live
  status (every agent Herdr detects), plus its task list with progress and its
  sub-agents for Claude Code.
  See [Session goal card](#session-goal-card).
- **Fold it when you need the room:** the panel folds to a thin strip, like Herdr's sidebar, and one click brings it back.
- **Follows your theme:** the frame, glow and text use your theme's colors.
- **Sample art included:** it works right after install, and your own photos replace
  the samples.

Requires the Herdr desktop app (`herdr-app`) 0.1.21 or newer.

**Latest release: [v0.3.0](https://github.com/tylerlim/herdr-photocard/releases/tag/v0.3.0)**
(2026-12-17). New in 0.3.0:
- **Your own photo folder:** show the photos of a folder you already keep. Photos you
  add, change or delete there follow on the panel. See [Use it](#use-it).
- **Sub-agents on the Session goal card:** the sub-agents Claude Code starts show after
  the task list, while they run and for 10 minutes after.
  See [Session goal card](#session-goal-card).
- **Lists that fold and open:** fold the task list or the sub-agents away, or open a long
  list in full.

Already installed? Run the installer again to update, as in [Install](#install). Every
version's changes are in [CHANGELOG.md](CHANGELOG.md).

## Quick start

1. **Install.** Start Herdr, then run the installer for your system (see [Install](#install)):
   ```powershell
   git clone https://github.com/tylerlim/herdr-photocard
   powershell -ExecutionPolicy Bypass -File herdr-photocard\scripts\install.ps1 -CopyLayout
   ```
   `-CopyLayout` switches Herdr from a read-only built-in layout to your own copy so the
   panel can dock in one step — including when run through a coding agent (`Ctrl+Shift+L`
   switches back, and personal layouts are left untouched). Add `-GoalHook` to also
   connect Claude Code's task list in the same command, or omit `-CopyLayout` to be asked
   first.
2. **See it.** The panel appears on the right with sample art.
3. **Add your photos.** Drag images onto the panel, or click the **gear**, then
   **Add photos…**. The sample art goes away once you have photos.
4. **Make it yours.** In the gear's settings, choose:
   - how often the photo changes (5 s, 30 s, 1 min, 5 min or Off)
   - Slide, Fade or no animation
   - in order or shuffled
   - the text on the card and the line under it
5. **Need the room?** Click the fold button at the panel's top right. The panel folds to
   a thin strip, and the same button on the strip brings it back at its old width. To
   remove it completely, use **gear › Panel › Hide**; then bring it back with
   **Ctrl+Shift+P** › **Photocard: show or hide panel**.

## Install

**Ask your agent.** In Herdr, ask your coding agent to *"add the herdr-photocard mod
from github.com/tylerlim/herdr-photocard"*. The app's own `AGENTS.md` tells agents how
to add shared mods.

Installed this way, only the mod folder is copied, so the Session goal card shows live
status but not Claude Code's task list. On a built-in layout, the layout has to be
duplicated *before* the folder is copied, because Herdr docks a mod only the first time it
sees it. If the panel is missing, run the installer below with `-CopyLayout` /
`--copy-layout`. To add the task list later, run
`node ~/.config/herdr-app/mods/photocard/hook/setup.mjs install`, or ask your agent to.
See [Turning the task list on](#turning-the-task-list-on).

**Or run the installer.** Keep Herdr running while you do this:

```powershell
# Windows (add -GoalHook to also connect Claude Code's task list)
git clone https://github.com/tylerlim/herdr-photocard
powershell -ExecutionPolicy Bypass -File herdr-photocard\scripts\install.ps1 -CopyLayout
```

```sh
# macOS / Linux (add --goal-hook to also connect Claude Code's task list)
git clone https://github.com/tylerlim/herdr-photocard
sh herdr-photocard/scripts/install.sh --copy-layout
```

The installer:
- switches a read-only built-in layout to your own copy when `-CopyLayout` /
  `--copy-layout` is passed (or asks in an interactive terminal; personal layouts are left
  untouched), and puts the panel in that copy if Herdr has seen Photocard before
- copies `mods/photocard` into `~/.config/herdr-app/mods/`
- creates your photos folder
- runs `herdr-app check`
- asks whether to add the [Session goal card](#session-goal-card)'s Claude Code hook
  (default no). Pass `-GoalHook` or `-NoGoalHook` (Windows), or `--goal-hook` or
  `--no-goal-hook` (macOS and Linux), to answer in advance.

The panel appears on the right. Run the installer again to update; your photos are
kept.

![Herdr with the Photocard panel on the right: a photo, and the Session goal card following Claude Code's task list](after-install.jpg)

*The panel at work: the Session goal card follows Claude Code's task list. The terminal
text on the left was replaced for privacy.*

> **Herdr's built-in layouts.** The built-in layouts (Herdr, Terminals, Herdr 98) are
> read-only, so a new panel can't dock into them (and palette commands like
> `photocard.settings` won't work until a copy of the panel is shown). If one is showing
> and Photocard isn't in any personal layout yet, the installer asks whether to switch you
> to your own copy of it. Ctrl+Shift+L switches back.
>
> The copy still follows your theme: the Herdr layout takes its colors from your theme
> setting, and a theme chosen in the theme picker applies to every layout. A copy of
> Terminals or Herdr 98 keeps that layout's own look as it was when copied. Herdr never
> updates a copy, so later changes Herdr makes to its built-in layouts don't reach it.
>
> To answer in advance — or when running non-interactively (such as through a coding
> agent) — pass `-CopyLayout` or `-NoLayoutCopy` (Windows), or `--copy-layout` or
> `--no-layout-copy` (macOS and Linux). Re-running with `-CopyLayout` / `--copy-layout`
> also works after an earlier install that skipped copying the layout. Herdr docks a mod
> by itself only the first time it sees it, so the installer then adds the panel to the
> new copy itself.
>
> If you installed by hand while on a built-in layout and see no panel, run the installer
> with `-CopyLayout` / `--copy-layout` while that layout is showing. **Duplicate layout**
> alone isn't enough: the copy has no panel, and Herdr won't dock a mod it has already
> seen.

## Use it

| To… | Do this |
|---|---|
| Add photos | Drop images on the panel or the settings page, or use **gear › Add photos…**, or copy files into `~/.config/herdr-app/photocard/photos/` |
| Show a folder of your own photos | **Gear › Your folder › Choose folder…**. Photos you add, change or delete there follow on the panel. **Unlink** goes back to only the photos added in the gallery; nothing in your folder is deleted |
| Remove a photo | **Gear**, then the **×** on its thumbnail (only the gallery's copy is deleted). A photo from your folder has no **×**: delete it in the folder |
| Next / previous | Click the card or the arrows, or use the palette (Ctrl+Shift+P): *Photocard: next photo* |
| Pause the slideshow | The pause button, or *Photocard: pause or play* |
| Fold or unfold the panel | The fold button at the panel's top right (on the folded strip it unfolds), **gear › Panel › Fold**, or *Photocard: fold or unfold panel* |
| Hide or show the panel | **Gear › Panel › Hide**. To bring it back, use *Photocard: show or hide panel* in the palette |
| Change timing, animation, fit, glow | **Gear** (*Photocard: settings*) |
| Show or hide the Session goal card | **Gear › Session goal › Show**, or *Photocard: show or hide session goal* |
| Put text on the card | **Gear › Card text**: for example `IU • LILAC`. Leave it empty for no text |
| Change or remove the line under the card | **Gear › Caption** |

Supported formats: JPG, PNG, WebP, GIF, BMP and SVG.

Photos live in `~/.config/herdr-app/photocard/photos/`, outside the mod folder.
Updating or removing the mod never touches them.

**Your own folder.** Herdr shows images only from its own folder, so the panel keeps a
copy of your folder's photos in `~/.config/herdr-app/photocard/folder/`. They take the
same disk space again. Only the folder's own files count, not its subfolders. A photo
edited while Herdr is closed keeps its old copy until you rename it or choose the folder
again. If the folder can't be read (a drive that isn't plugged in), the panel keeps
showing its copies.

**Keyboard shortcuts (optional).** Add these to `~/.config/herdr-app/keys.json`:

```json
{
  "global": {
    "alt-]": "photocard.next",
    "alt-[": "photocard.prev",
    "alt-p": "layout.toggle:photocard"
  }
}
```

On first start, the panel renames its block in your layout from Herdr's random id to
`photocard`. That is how the palette entry and `layout.toggle:photocard` find it.

It leaves the id alone if you named the block yourself, or if anything else in the
layout refers to it. In that case, use your own id with `layout.toggle`; the hide
button still works.

## Session goal card

Under the photo, a card follows the agent you're looking at. That's the focused pane's
agent, or else the agent whose status changed most recently.

### Which AI agents work

| Agent | Title, status chip, time in state | Task checklist, progress and sub-agents |
|---|---|---|
| **Claude Code** | ✅ | ✅ with the optional hook ([why](#why-the-task-list-needs-a-hook)) |
| **Every other agent Herdr detects**: Codex, Gemini CLI, GitHub Copilot CLI, Cursor, OpenCode, Amp, pi, Qwen Code, Kimi, Kiro, Cline, Droid, Devin, Grok, Antigravity and more | ✅ | ❌ not yet. [They can add it](#adding-another-agent) |
| A plain shell, editor or other program | ❌ not an agent: the card keeps showing your most recently active agent, or *"Focus an agent's pane…"* when none is running | ❌ |

The status part needs nothing extra. Herdr already watches every agent's terminal to
know whether it's working, waiting for you, or done, and the card shows what Herdr
knows. The agent list comes from Herdr's own detection, so it grows as Herdr adds
agents.

**What the card shows for every agent:**
- the session's title (your pane name, or the terminal's title)
- a status chip: Working, Needs you, Done or Idle
- how long it has been in that state

**What Claude Code with the hook adds:**
- the task list Claude makes for bigger jobs: done ✓, in progress ⚡, to do ☐
- a "3/4 tasks complete" progress bar
- the percentage on the chip
- the sub-agents Claude starts, after the task list: ⚡ with how long it has run, then
  ✓ *Done* for 10 minutes once it finishes. The two newest show, then "+N more".

**Folding and opening the lists.** Click the session's title to fold the task list away
(its progress bar stays), and click **Sub-agents** to fold that section. Click again to
bring it back; the arrow on the right shows which way it is. Click **+N more** to open the
whole list, which scrolls when it's long, and **Show less** to put it back.

Claude writes a task list only for multi-step work, so many sessions show status only.
That's normal.

Sub-agents show by their type (*Explore*, *General purpose*, *Code reviewer*…), because
that's what Claude Code tells hooks about them. A sub-agent can't make a task list of its
own, so its work shows only as that one row. The list also shows in a session without
tasks. A sub-agent that never reports back (for example when you interrupt it) drops off
after 2 hours.

> **Newer Claude models don't make task lists unless you turn them on.** Since Claude
> Code 2.1.268, the task tools (`TaskCreate`, `TaskUpdate`, `TodoWrite`) are offered
> only on Claude 3.x, Opus 4.0–4.7, Sonnet 4.0–4.6 and Haiku 4.5. That's from
> [Claude Code's changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md).
>
> On Opus 4.8, Sonnet 5, Opus 5.5 and other newer models, the hook has nothing to show
> until you turn the tools back on. Add this to Claude Code's `settings.json`:
>
> ```json
> { "env": { "CLAUDE_CODE_ENABLE_TODO_TOOLS": "1" } }
> ```
>
> Merge it into the file's existing `"env"` section if it has one, then restart Claude
> Code. Photocard's installer doesn't change this for you, because it changes which
> tools Claude has.

### Why the task list needs a hook

Herdr sees each agent's *screen*, not its *plan*. Claude Code keeps its task list
inside the running session. It isn't in a file another program can read, so neither
Herdr nor Photocard can see it. The same goes for the sub-agents it starts.

Claude Code's supported way to share it is a **hook**: a small command that Claude Code
runs after certain actions, handing it the details. Photocard's hook runs each time
Claude creates or updates a task, and when a sub-agent starts or stops. It copies the
list into a small file the panel watches, and that is all it does.

Without the hook, everything else works; the card simply shows status only.

### Turning the task list on

It needs Node.js 18 or newer. The installer asks before adding the hook, and the
default is no. You can also add or remove it yourself at any time:

```sh
node ~/.config/herdr-app/mods/photocard/hook/setup.mjs install    # or: uninstall, status
```

That edits Claude Code's settings (`~/.claude/settings.json`, or
`$CLAUDE_CONFIG_DIR/settings.json`). It adds four entries and changes nothing else in
the file:
- a `PostToolUse` hook for `TaskCreate|TaskUpdate|TodoWrite`: Claude's task tools
- `SubagentStart` and `SubagentStop` hooks, for the sub-agent list
- a `SessionEnd` hook, which cleans up when the session ends

All four run `node '…/mods/photocard/hook/photocard-goal.mjs'`. If you added the hook
with an older Photocard, which had only the first and last entries, running the
installer again (or `setup.mjs install`) adds the two sub-agent entries.

The previous file is kept as `settings.json.photocard-backup`. Your other hooks stay
exactly as they were. Claude Code normally picks up the change without a restart.

**What the hook does and doesn't do:**
- It never prints anything and always exits 0, so it can't change what Claude does or
  sees.
- It doesn't use the network.
- It writes one small file per session to `~/.config/herdr-app/photocard/goals/` and
  deletes it when the session ends. Files left behind for a week are removed.
- It runs only for Claude's task tools and when a sub-agent starts or stops, not for
  every command, so it doesn't slow Claude down.

**How the card picks a file:**
- The file must come from the folder the agent's pane is in (where Claude Code
  started).
- It must come from the same kind of agent.
- When several match, the newest wins.
- A list with every task done stops showing 30 minutes after its last change, so the
  next session in that folder starts clean.

### Settings

**Settings › Session goal** has these options:
- **Show:** on or off. The palette's *Photocard: show or hide session goal* does the same.
- **Cheer points:** off by default. Adds a "+150 cheer points" line, 50 per finished task.
- **Claude Code:** says whether the hook is connected. It checks the settings file the
  setup script used, noted in `photocard/hook.json`, or else `~/.claude/settings.json`.

### Adding another agent

Any agent, or a hook of its own, can fill the checklist by writing this file:
`~/.config/herdr-app/photocard/goals/<session-id>.json`. The session id may use only
letters, digits, `-` and `_`.

```json
{
  "version": 1,
  "app": "codex",
  "cwd": "/path/the/agent/runs/in",
  "updated": 1765890000000,
  "tasks": [
    { "id": "1", "text": "Read the code", "status": "completed" },
    { "id": "2", "text": "Write the fix", "status": "in_progress" },
    { "id": "3", "text": "Run the tests", "status": "pending" }
  ]
}
```

- `app` should match the name the agent reports to Herdr, such as `codex` or `pi`.
- `updated` is milliseconds since 1970.
- Write the file next to its final name and rename it into place, so the panel never
  reads half a file.

A built-in hook for another agent is a welcome contribution: see
[CONTRIBUTING.md](CONTRIBUTING.md).

## What it can do on your computer

Herdr asks shared mods to say this up front. Photocard:
- **Doesn't use the network.**
- **Reads** your photos folder, the folder you choose in settings, and the files you
  pick or drop. It watches the chosen folder for changes.
- **Writes** only under `~/.config/herdr-app/photocard/`.
- **Renames** its own block in the shown layout to `photocard` when Herdr gave it a
  random id. It uses the app's `layout.set`, which also saves your current panel sizes
  into the layout file. It hides and shows that block when you ask, and folds it by
  resizing it (`layout.resize`), which Herdr keeps like a drag. It remembers the
  panel's last full width in the mod's `localStorage` to unfold back to it.
- **Runs** a file manager (`explorer`, `open` or `xdg-open`) for **Open folder**.
- **Runs a copy** (PowerShell on Windows, `cp` elsewhere) when a picked file or the
  chosen folder is outside your home folder, and lists such a folder the same way
  (PowerShell or `ls`).
- **Reads** Claude Code's settings file, to show whether the goal card's hook is connected. Only the installer and `hook/setup.mjs` change that file, and only after
  you say yes.
- **The optional Claude Code hook** reads what Claude Code sends it on stdin. It writes
  only `~/.config/herdr-app/photocard/goals/`.

## Uninstall

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File herdr-photocard\scripts\uninstall.ps1
```

```sh
# macOS / Linux
sh herdr-photocard/scripts/uninstall.sh
```

The uninstaller:
1. **Removes the panel** from your own layouts. Each changed layout is backed up as
   `<name>.json.old-photocard` first, and Herdr's built-in layouts are never touched.
   If a layout can't be cleaned safely, the uninstaller stops and tells you which
   layout. This happens when the panel is the only thing in its column, or when a
   layout option names it. The mod then stays installed, because Herdr can fall back
   to its default layout when a layout's mod is missing.
2. **Removes the Session goal card's Claude Code hook**, if you added it, and only that.
   It runs while the hook script still exists. The settings file is backed up first.
   If Node.js isn't available, the uninstaller says what to remove by hand, and keeps
   the mod until you have.
3. **Deletes the mod**: `~/.config/herdr-app/mods/photocard`, and the session goal files.
4. **Keeps your photos** in `~/.config/herdr-app/photocard/`. Add `-RemovePhotos` (Windows)
   or `--remove-photos` (macOS and Linux) to delete them too.

Any layout copy you made for the panel stays yours: Ctrl+Shift+L switches layouts.
On macOS and Linux the layout step uses Python; without Python, the script says which
layouts still need the `{"mod": "photocard"}` block removed by hand.

## Troubleshooting

- **No panel after installing, or `unknown command "photocard.settings"`.** Mod commands
  only work while a copy of the panel is shown. If you are on a built-in layout and one of
  your own layouts has the panel, switch to it with Ctrl+Shift+L. If none has it, run the
  installer again with `-CopyLayout` / `--copy-layout`. If you are on your own layout, the
  panel may be hidden: run **Photocard: show or hide panel**. If that layout has no panel
  at all, switch to the built-in Herdr layout and run the installer with `-CopyLayout` /
  `--copy-layout`.
- **Photos look cropped.** That is **Fill the card**. Choose **Whole photo** in settings to
  see the entire image.
- **A photo doesn't appear.** Check that it is JPG, PNG, WebP, GIF, BMP or SVG, and run
  `herdr-app status` to see any errors.
- **The panel is a thin strip.** It's folded: click the button at its top.
- **The panel is gone.** It may only be hidden: press **Ctrl+Shift+P** and run
  **Photocard: show or hide panel**.
- **No panel after uninstalling and installing again.** Herdr docks a mod by itself only
  the first time it sees it. Run **Duplicate layout** from the palette, delete
  `~/.config/herdr-app/mods/photocard`, then run the installer again. Or add this block
  to your layout's `children` in `~/.config/herdr-app/layouts/<name>.json`:
  `{ "id": "photocard", "type": "block", "content": { "mod": "photocard" }, "size": { "px": 300 } }`.
- **The goal card shows no tasks.** Claude Code writes a task list only for multi-step
  work. On newer models it writes none at all until you set
  `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`; see [Which AI agents work](#which-ai-agents-work).
  Check that **Settings › Session goal › Claude Code** says *Connected*. Claude Code
  normally picks up a new hook without a restart. If tasks still don't appear, restart
  the session. Tasks created before the hook was added appear once they change. The card
  matches by folder, so the agent's pane must be in the folder Claude Code was started in.
- **The goal card shows no sub-agents.** The sub-agent entries came after the first
  version of the hook. Run the installer again, or
  `node ~/.config/herdr-app/mods/photocard/hook/setup.mjs install`, then start a new
  sub-agent. Finished sub-agents leave the list after 10 minutes.
- **Two Claude Code sessions in one folder** show the same list: whichever changed last.
  A resumed session (`--resume`) shows its list again at its next task change.
- **The goal card is missing.** It's hidden when the panel is shorter than about 560 px,
  so the photo keeps its room. It's also hidden when **Show** is off.

## Development

```sh
npm test            # tests (node:test): the panel's logic, the goal card, the Claude Code hook, the installer
npm run coverage    # with a coverage report (80% line minimum)
```

The mod is plain JavaScript for Herdr's gpui-kit runtime. The type files in
`~/.config/herdr-app` (`herdr.d.ts`, `gpui-kit.d.ts`) describe the API. `RECIPE.md` is
the brief for rebuilding it from scratch, and `docs/` has the plan. See
[CONTRIBUTING.md](CONTRIBUTING.md) to send a change.

## License

MIT. The sample art in `mods/photocard/samples/` is original and under the same license.
