# Changelog

## 0.3.0 (2026-12-17)

**Your own photo folder**
- **Gear › Your folder › Choose folder…** shows the photos of a folder you choose, next to
  the ones added in the gallery. Photos added, changed or deleted in that folder follow
  on the panel. **Unlink** goes back to only the gallery's photos, and
  deletes nothing in your folder.
- Herdr shows images only from its own folder, so the panel keeps copies in
  `photocard/folder/`. Photos from the folder have no **×** in settings: delete them in
  the folder.

**Sub-agents on the Session goal card**
- With Claude Code, the card lists the sub-agents Claude starts, after the task list:
  ⚡ and how long it has run, then ✓ Done for 10 minutes. The two newest show, then
  "+N more". It also shows in sessions without a task list.
- Lists on the card fold and open: click the session's title or **Sub-agents** to fold
  that list away, and **+N more** to see the whole list (it scrolls); **Show less** puts it
  back.
- The hook now also runs on `SubagentStart` and `SubagentStop`. An older install shows
  as connected, and the installer adds the two new entries when it refreshes the hook.

## 0.2.0 (2026-12-17)

**Installers**
- The README's install commands now pass `-CopyLayout` / `--copy-layout`, so one command
  sets everything up, also when a coding agent runs it.
- The built-in layout check and `-CopyLayout` / `--copy-layout` now run whenever Photocard
  isn't docked in any personal layout yet, not only on the very first copy. Re-running the
  installer after a non-interactive run or while Herdr wasn't running now warns clearly or
  clones the layout when `-CopyLayout` / `--copy-layout` is passed.
- Herdr docks a mod only the first time it sees it, so on such a re-run the installer adds
  the panel to the new copy of the layout itself. Before, the copy had no panel.
- Once Photocard is docked in one of your layouts, `-CopyLayout` / `--copy-layout` no
  longer makes another copy of a built-in layout (which wouldn't have the panel) on every
  update.

**Fold the panel**
- The header's hide button is now a fold button. The panel folds to a thin strip, like
  Herdr's sidebar, and the strip's button brings it back at its last width. Before, a
  hidden panel could only come back through the palette.
- Also **gear › Panel › Fold** and *Photocard: fold or unfold panel*. **Hide** stays in
  settings for removing the panel completely.

**Session goal card**
- A card under the photo follows the agent you're looking at. It shows the session's
  title, a live Working / Needs you / Done / Idle chip, and how long the agent has been
  in that state. Works for every agent Herdr detects.
- With Claude Code, the card can show the session's task list and progress. This needs
  an opt-in hook (`hook/photocard-goal.mjs`):
  - It runs on `TaskCreate`, `TaskUpdate` and `TodoWrite`, and at `SessionEnd`.
  - It writes one small file per session under `photocard/goals/`.
  - It is silent and always exits 0.
- **Settings › Session goal:**
  - show or hide the card (also *Photocard: show or hide session goal* in the palette)
  - optional cheer points
  - whether the hook is connected
- The installers ask before adding the hook. To answer in advance, pass `-GoalHook` /
  `-NoGoalHook` or `--goal-hook` / `--no-goal-hook`.
- Install through an agent (Herdr's shared-mod process copies only the mod folder)
  keeps the card on live status. The README shows how to add the hook afterwards.
- The README notes that Claude Code 2.1.268+ offers task lists only on older models.
  On newer ones, set `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`.
- The uninstallers remove the hook first, keeping a backup of Claude Code's settings.
  Only Photocard's own entries are changed.

## 0.1.0

First release.

**The panel**
- A photo gallery panel for the Herdr desktop app. It docks on the right and shows a
  gradient-framed card with a pulsing glow.

**The slideshow**
- It changes the photo every 5 s, 30 s, 1 min or 5 min, or never.
- It slides or fades to the next photo, or swaps at once.
- Photos go in order or shuffled.
- Click the card, the arrows or the palette to step, and the pause button to stop.

**The settings page**
- Timing, animation, order, photo fit (fill or whole), glow, the card text and the
  caption.
- Add photos with the picker or by dropping them, remove them, or open the folder.

**Hide and show**
- A header button and a settings button hide the panel.
- The palette entry *Photocard: show or hide panel*, or `layout.toggle:photocard` on a
  key, toggles it.

**Your photos and the samples**
- Photos are kept in `~/.config/herdr-app/photocard/photos/`, outside the mod, so
  updates never touch them.
- Three original sample artworks show until you add photos.

**Install and uninstall**
- Installers for Windows (PowerShell) and macOS/Linux (sh). They offer to copy a
  built-in layout so the panel can dock.
- Uninstallers remove the panel from your layouts, keeping backups, before deleting
  the mod. Your photos stay unless you ask.
