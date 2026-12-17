# Photocard

A panel on the right side of the Herdr window shows one photo at a time inside a
glowing, gradient-framed card, like a collectible photocard. The photo changes by
itself every 30 seconds, sliding sideways to the next one. A caption sits under the
card. A gear opens a settings page where the person picks photos, timing, animation
and the card's text.

![Photocard](preview.png)

> **For agents adding this mod:**
> - Copying `mods/photocard/` is all the panel needs.
> - Herdr's built-in layouts (`main`, `terminals`, `win98`) are read-only, so a new mod
>   can't dock into them. If `herdr-app status` reports one, ask the person before running
>   `herdr-app do layout.clone '{"name":"<layout>"}'` (or running the installer with
>   `-CopyLayout` / `--copy-layout`). Clone *before* copying `mods/photocard/`: Herdr
>   docks a mod only the first time it sees its folder, so a layout cloned afterwards has
>   no panel.
> - The Session goal card's Claude Code hook is optional, and it edits
>   `~/.claude/settings.json`. Ask the person first. If they agree, run
>   `node ~/.config/herdr-app/mods/photocard/hook/setup.mjs install`.
> - On newer Claude models, task lists also need `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` in
>   Claude Code's settings `env`. That changes Claude's tools, so it's also the
>   person's call.

## What you see

**The panel.** A full-height column docked on the right, 300 px wide, on the theme's
`chrome` background.

**Header row** (46 px):
- On the left: a sparkles icon (14 px, `accent`) and "Photocard" (12.5 px, medium,
  `muted`).
- On the right: 26 px icon buttons (`dim`, hovering to `hover`/`foreground`) for
  previous, pause/play and next, then a gear and a fold button (`panel-right`: a panel
  icon with its right column marked).
  - Previous and next show only with 2+ photos.
  - Pause/play shows only with 2+ photos and an interval other than Off.

**The card:**
- 14 px side padding. Its height is 1.42 × its width, shrunk to fit the panel's height.
- **Frame:** a rounded rectangle (16 px radius) painted with a 150° linear gradient
  from `accent` to `ansi13`, with a large shadow.
- **Photo area:** inset 8 px with a 10 px radius, on the `background` color.
- **Glow:** a 2 px `accent` border over the whole card whose opacity pulses
  0.25 ↔ 0.95 every 2.6 s.
- **Title ribbon:** 14 px above the photo's bottom edge, only when the card text isn't
  empty. It is empty by default.
  - 19 px bold `accent` text.
  - A pill with `background` at 75% opacity, a 1 px `accent` border at 50%, and 10 px
    radius.

**Caption** under the card:
- The subtitle: 14 px semibold `foreground`, default "Official Photocard".
- Below it, 11.5 px `dim`: "3 of 12 · every 30 s". This reads "· paused" when paused,
  and "Sample art · drop your photos here · …" while showing the samples.

**Empty state.** Shown only if even the samples are missing: a bordered box with an
image icon, "Drop photos here" and an **Add photos…** button.

**Settings page.** A centered 560 × 660 dialog on `popover`.
- **Header:** the title "Photocard settings", an "Esc" hint and a close ×.
- **SLIDESHOW section:**
  - Change photo: 5 s / 30 s / 1 min / 5 min / Off
  - Animation: Slide / Fade / None
  - Order: In order / Shuffle
- **LOOK section:**
  - Photo fit: Fill the card / Whole photo
  - Glow: On / Off
  - Card text and Caption: text inputs
  - Panel: **Fold** (`panel-right`) and **Hide** (`panel-hide`) buttons, with the
    wrapping hint "Fold leaves a thin strip with a button to bring the panel back. Hide
    removes it until you run Photocard: show or hide panel (Ctrl+Shift+P)."
- **PHOTOS section:**
  - The count, plus **Open folder** and **Add photos…** (primary) buttons.
  - A **Your folder** row: the chosen folder (cut at the start, so its own name shows) or
    "None", **Choose folder…** / **Change…**, and **Unlink** while one is chosen.
  - A hint line.
  - A wrapping grid of 92 × 124 thumbnails, each with a 22 px round × in the top
    right. There's no × on the samples or on photos from the chosen folder.
- **Footer:** "Changes save automatically." and a **Done** button.
- **Choice rows:** segmented pills on `raised`, with the selected one drawn `solid` /
  `solid_foreground`.

### Session goal card (0.2.0)

**Placement.** Under the caption, full width, on `surface`, with a 1 px `accent` border
at 35% and radius 14.

**Height.** It reserves an exact height built from fixed row heights (`GOAL_ROWS` in
`session.js`), so the photo card shrinks to fit. It's hidden below a 560 px panel.

**Rows, top to bottom:**
1. A target icon, "Session Goal", and a sparkle.
2. A status chip in the theme's `working` / `blocked` / `done` / `idle` color, at 15%
   behind a dot (the dot pulses while working). It reads "Working · 75%" when there are
   tasks. The time in state is on the right.
3. The title (pane name, else the terminal title without spinner glyphs), bold, one line.
4. With tasks:
   - up to four rows around the task in progress: a filled check box (done, struck
     through), ⚡ plus "In progress…" (active), or an empty box
   - "+N more" when some are cut
   - "N/M tasks complete" with a star, and the percentage
   - an 8 px bar whose width animates
   - optional "Goal bonus: +N cheer points", 50 per finished task
5. With sub-agents (running, or finished in the last 10 minutes), after the tasks or
   in place of the hint:
   - "Sub-agents" in `muted`, and "N running" in `accent` on the right
   - the newest two (one below an 820 px panel): ⚡ with the name in medium weight and
     the time running in `accent`, or a check box at 55% with the name and "Done" in
     `dim`. Names come from the agent type: "general-purpose" → "General purpose".
   - "+N more" when some are cut
6. Without tasks or sub-agents: one hint line instead.

**Folding and opening.** The title (with tasks) and the "Sub-agents" heading end in a
`dim` chevron: down when shown, right when folded. Clicking one folds that list away; a
folded task list keeps its "N/M tasks complete" bar. "+N more" (with a chevron down) opens
the whole list in a box up to 4 rows taller (sub-agents: up to 4 rows) that scrolls with a
scrollbar, and turns into "Show less". `listLayout` in `session.js` works out the rows and
the height to reserve. The panel keeps these choices until Herdr restarts.

**Data.**
- The agent comes from `agents()`: the focused one, else the agent in the focused pane,
  else the highest `seq`.
- Its folder comes from `panes()`.
- The goal is the newest `photocard/goals/*.json` that:
  - was written within 24 h (30 min once every task is done)
  - comes from that folder, either the session's first folder (`root`) or its current
    `cwd`, with parents not matching
  - comes from the same kind of agent (`agentKind`)
- The Claude Code hook writes those files (see `hook/`). The panel watches the folder.
- A file's `subagents` come from `SubagentStart` / `SubagentStop`:
  `{ id, type, status: "running" | "done", started, ended }`, the newest 30. A running
  one older than 2 h is treated as lost.

## How it behaves

- **Timer.** A 1-second tick advances to the next photo when the chosen interval has
  passed. The time resets when the photo changes by hand, and the tick holds while the
  window is hidden.
- **Slide.** The new photo moves in from the right over 520 ms ease-in-out, and the old
  one leaves to the left. Going back reverses this.
- **Fade.** The old photo fades out over 700 ms on top of the new one.
- **None.** Photos swap at once.
- **Clicks.** Clicking the card goes to the next photo. The header buttons and the palette
  entries *Photocard: next photo / previous photo / pause or play / settings* do the same
  things (mod commands `next`, `prev`, `toggle`, `settings`, plus `hide` and `fold`).
- **Fold and unfold**, like Herdr's own sidebar, so the panel never disappears by
  accident.
  - The fold button, **Fold** in settings and the `fold` command (palette:
    *Photocard: fold or unfold panel*) run `layout.resize {id, px: 44}`.
  - Narrower than 160 px (folded, or dragged that narrow), the panel draws a rail
    instead: `chrome` background, the same fold button in a 44 px header row (tooltip
    "Show Photocard"), and a sparkles icon under it.
  - The button on the rail, or `fold` again, resizes back to the last full width. The
    panel saves its width to `localStorage` (`photocard.width`) at most once a second
    while it's 160 px or wider; unfolding uses it, kept within 200–640 px (300 if none).
  - A resize is a layout click, so it survives restarts without editing the layout file.
- **Hide and show.**
  - **Hide** in settings and the `hide` command run
    `layout.hide {id: "photocard"}`.
  - The palette entry *Photocard: show or hide panel* is the app command
    `layout.toggle {id: "photocard"}`, so it works while the panel is hidden.
  - A hidden copy can't receive its own mod commands.
- **Shuffle** picks a random other photo; with two photos it just alternates.
- **Fill** covers the photo area and crops the overflow evenly. **Whole** fits the
  photo inside the area.
- **Dropping image files** on the panel or the settings page copies them into the
  gallery, and the panel jumps to the first new photo. Non-images are skipped, a toast
  reports the result, and name clashes get " (2)" and so on.
- **Folder changes show up live.** Adding, removing or replacing files in the photos
  folder updates the panel and the settings grid.
- **Restarts.** The panel comes back on the photo it showed last.
- **Agent status doesn't change the panel.** It is purely personal decoration.

## Built from

**Mod `photocard`.** `mod.json` sets `"place": "right"` and `"size": 300` (it docks
itself on first install), plus five palette entries.

**Block id.** Herdr docks a new mod under a random block id. On its first live start,
the panel renames its own block to `photocard`:
- It reads `layout()` and finds the one block whose `content.mod` is `photocard`.
- It renames that block only when all of these hold:
  - it is the only such block
  - its current id looks generated (long hex)
  - no other node uses `photocard`
  - nothing else in the tree names the old id, such as an option's `set` patch or a
    stack's `active`
- It retries during the first 30 s, because a just-docked block may not be in
  `layout()` yet.
- It applies the change with `run("layout.set", { layout })`.

The pure helper `planBlockId` returns `rename` (with the new tree), `named`, `absent`
or `skip`, and the other nodes stay as they were. Hide always uses the block's actual
id, whatever it is.

**Files:**
- `main.js` exports the `View`. With `props().settings` it is the settings page;
  otherwise it is the panel. The settings page opens with
  `openOverlay({ mod: "photocard", kind: "dialog", width: 560, height: 660, props: { settings: true } })`.
- `panel.js` and `settings.js` are the two views.
- `slideshow.js` holds the slideshow state, with no Herdr imports and unit tests:
  - the current, waiting and leaving photo, and the direction
  - per-photo element ids, so only moving photos animate
- `photos.js` handles files, including the copies of the chosen photo folder.
- `logic.js` holds pure, unit-tested helpers: image-size parsing (PNG, JPEG, GIF,
  WebP, BMP, SVG), natural sort, free file names, settings validation, the order, slide
  placements, card geometry, PowerShell literals, changed-path matching and the
  block-id rename.
- `ui.js` holds the settings store, icons, buttons, the gradient frame, and the block
  id with hide.

**Storage:**
- **Photos:** `~/.config/herdr-app/photocard/photos/`, outside the mod folder, so
  updates never touch them. Sample SVGs live in `mods/photocard/samples/` and show
  only while that folder has no photos.
- **Settings:** `shared("photocard.settings")`, validated on read:
  `{ interval, motion, fit, order, glow, title, subtitle }`.
- **Last photo:** `localStorage("photocard.current")`.

**`herdr` functions used:** `appHome`, `checking`, `closeOverlay`, `exec`, `layout`,
`nextCommand`, `notify`, `openOverlay`, `pickFiles`, `props`, `run` (`layout.set`,
`layout.hide`), `settings` (zoom), `setShared`/`shared`, `theme`, `watchFolder` and
`window`. It also uses `fs/promises` (`readdir`, `readFile`,
`writeFile`, `mkdir`, `exists`, `unlink`).

**Programs it runs:**
- `explorer`, `open` or `xdg-open` for **Open folder**.
- A copy, only when `fs` can't read a picked file outside the home folder:
  - **Windows:** `powershell -NoProfile -NonInteractive -Command [System.IO.File]::Copy('src', 'dst', $true)`,
    with single-quoted literals in which every quote character is doubled.
  - **Elsewhere:** `cp -f -- src dst`.
  - Never `cmd /c copy`: cmd runs `&`, `|`, `^` and `%` found in file names.

**No network.**

**Motion:**
- Each photo is an absolutely positioned box with a stable `id`, plus
  `.transition("left" | "opacity")`.
- Slide keeps the previous and next photos parked at −W and +W, so a change only moves
  targets. Photos that neither arrive nor leave get fresh ids, so nothing crosses the
  card.
- A one-shot timer about 90 ms after each move re-ids the photo that left.
- The glow uses `.loop("opacity")`. Nothing redraws on a timer.

**Art:** original SVG icons and three original 550 × 780 sample SVGs (lilac moon,
mint bubbles, peach sunset).

## Watch out

- **`image()` needs pixel sizes.** `image(path).size_full()` lays out at zero inside
  these boxes, so always give `w`/`h` in pixels.
- **Sizes are in window pixels.** `on_size_change` reports window px; divide by
  `settings().zoom` before using them as element lengths.
- **`image()` loads only from the app folder.** Picked files are copied in.
  `fs.readFile` can't read outside the home folder, hence the copy fallback.
- **The chosen folder is shown through copies** in `photocard/folder/`, apart from
  `photocard/photos/`, so changing or stopping it never touches photos added in the
  gallery. Only the live panel syncs (by name, plus the paths a watch reports), one sync
  at a time. A `.source` file records which folder the copies came from: a new folder
  copies everything again, since two folders can share names. A folder that can't be
  read keeps its copies, and an empty one removes them. Listing a folder outside the
  home folder uses PowerShell or `ls`, like the copy. See `docs/PHOTO_FOLDER_PLAN.md`.
- **Adding photos under `mods/<name>/` would reload the mod.** Keep photos elsewhere.
- **Built-in layouts are read-only.** A mod installed while one is shown doesn't dock, so
  its palette `<mod>.<command>` actions fail with `unknown command`. The installer checks
  whether Photocard is in any personal `layouts/*.json` and offers to duplicate the layout
  (or honors `-CopyLayout` / `--copy-layout`) until it is docked.
- **Herdr docks a mod only the first time it sees its folder** (it keeps the names in
  `seen.json`). Duplicating the layout afterwards gives a copy without the panel. So when
  the mod folder is already there (or `seen.json` names it), the installer adds the
  `{"mod": "photocard"}` block to the end of the copy's outermost row itself, after the
  mod is in place.
- **A layout block whose mod is missing** can make Herdr fall back to the default
  layout. So `scripts/uninstall.*` removes the `photocard` block from the person's own
  `layouts/*.json` before deleting the mod:
  - It writes through a temporary file and keeps a `.old-photocard` backup that never
    overwrites an older one.
  - It never touches the built-in layouts and never edits `layouts/.state/`.
  - It keeps the mod installed if any layout can't be cleaned (the block is the only
    item in its list, or an option or stack names it).
  - PowerShell refuses files with dates it would rewrite.
- **A mod docks itself only on first sight.** After an uninstall, a reinstall may not
  dock again: duplicate the layout, or add the block by hand.
- **`layout.set` on a personal layout also writes the saved clicks into the file.**
- **Folder watches can end.** `watchFolder` resolves `[]` when the app reclaims an idle
  watch. Start a new one, and reload when starting.
- **`herdr-app` is a windowed program on Windows.** PowerShell must `Start-Process -Wait`
  it to read its output and exit code.
- **Memory.** Large photos are decoded at full size. The panel keeps at most three in its
  tree, and the settings grid shows every photo while open.
- **Limits:** the title and caption are cut at 60 characters, and there are five interval
  choices.

- **Goal files are written by another program.** The hook replaces each file in one
  rename, but read defensively: skip files that don't parse, and re-read on the next
  change. The hook serializes writers per session with a lock directory, because Claude
  can update several tasks at once.
- **Claude Code's settings belong to the user.** Edit only entries whose command names
  `photocard-goal.mjs`. Keep a backup, write in one rename, and refuse invalid JSON.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/photocard` passes.
- After install, the panel shows on the right with the lilac-moon sample, no text on
  the card, and "Official Photocard" under it.
- The block is named `photocard` in the layout. *Photocard: show or hide panel* hides
  it and brings it back.
- With 30 s selected, the photo slides to the next one after 30 s, and clicking the card
  advances at once.
- Dropping a JPG on the panel adds it to `~/.config/herdr-app/photocard/photos/`, the
  samples disappear, and the card shows the new photo filling the frame.
- In settings:
  - Fade makes the next change cross-fade.
  - Whole photo shows the entire image.
  - Glow Off removes the pulsing border.
  - Typing in Card text updates the ribbon live.
- Removing the last photo brings the samples back.
- With a goal file for the focused agent's folder, the Session goal card shows its
  checklist and progress. Piping sample `TaskUpdate` payloads into the hook updates it
  live. Turning **Session goal › Show** off removes the card and gives the room back to
  the photo.
