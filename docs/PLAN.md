# Photocard: plan

## 1. Product (PRD)

**What it is.** A shareable mod for the Herdr desktop app (`herdr-app`). It shows
a framed "photocard" on the right side of the window. The photo changes on a
timer with a slide or fade, and the person picks the photos and the look from
the mod's own settings page. The mod is published on GitHub with the topic
`herdr-mod`, so it is listed at herdr.dev/mods.

**Who uses it.** Anyone on herdr-app who wants a personal photo on screen while
agents work. They install it by copying one folder, or by asking their agent to
add it from herdr.dev/mods.

**Must have**
- It docks on the right by itself when installed (`mod.json` `"place": "right"`),
  with no layout editing.
- It works immediately with built-in sample art, and the samples go away once
  the person adds their own photos.
- An automatic slideshow every 5 s, 30 s, 1 min or 5 min, or off.
- A slide, fade or no animation between photos.
- Photos are easy to change: drop files on the panel, use **Add photos…** in
  settings, or copy files into the photos folder. Changes show up live.
- A **settings page** (the gear on the panel), which saves as you change it:
  - Slideshow: interval, animation and order (in order or shuffle).
  - Look: fit (fill the card or show the whole photo), glow, and the text on and
    under the card.
  - Photos: thumbnails with remove buttons, Add photos and Open folder.
- Previous, pause/play and next controls, also in the command palette.
- Follows the person's theme colors, light or dark.

**Out of scope:** changing anything inside a terminal; other parts of the window.

## 2. Architecture

```
herdr-photocard/                 the GitHub repo
  mods/photocard/                the mod: copy this into ~/.config/herdr-app/mods/
    mod.json                     docks right, 300 px; palette entries
    main.js                      the View: the panel, or the settings page when opened with props.settings
    panel.js                     the card, caption, controls, timer, folder watch, drop, commands
    settings.js                  the settings page (dialog)
    photos.js                    folder I/O: list, add, remove, open, read size
    logic.js                     pure functions, unit-tested (no host imports)
    ui.js                        shared look: settings store, icons, buttons, frame
    icons/*.svg, samples/*.svg   icons and sample art (original, MIT)
  scripts/install.ps1|install.sh copies the mod into ~/.config/herdr-app/mods/
  tests/logic.test.js            node:test
  RECIPE.md, preview.png         what herdr.dev/mods shows
  docs/                          this plan and the task list
```

**Where photos live.** In `~/.config/herdr-app/photocard/photos/`, outside the
mod folder:
- Updating or reinstalling the mod never touches the person's photos.
- Adding a photo doesn't hot-reload the mod's code. Saving any file under
  `mods/<name>/` reloads the mod.
- `image()` can load them, because they are under the app folder.

**State**
- `shared("photocard.settings")` holds every setting. It persists, and every copy
  re-renders when it changes, so the panel follows the settings page live.
- `localStorage("photocard.current")` remembers the photo shown last.
- Pause is kept per session.

## 3. System design

**Timing.** A 1 s `cx.timer.every` tick compares elapsed time with the interval.
- It only redraws when the photo changes.
- It holds while the window is hidden.
- A new interval applies without restarting anything.

**Slide.** The current photo sits at `left 0`, the next one at `+W` and the
previous one at `-W`. Each has a stable element id and `.transition("left")`.
- Changing photo moves the targets, and GPUI animates them natively.
- Photos that neither arrive nor leave get fresh ids, so nothing crosses the card.
- A one-shot settle timer refreshes the ids after the move, which keeps two-photo
  galleries right.

**Fade.** The outgoing photo is drawn above the incoming one and animates
`opacity 1 → 0`.

**Fit.** `image()` has no object-fit setting.
- *Fill* reads the file's pixel size from its header (PNG, JPEG, GIF, WebP, BMP,
  or an SVG's width/height/viewBox). It sizes the image to cover the box and
  centers it inside an `overflow_hidden` box.
- *Whole photo* uses `size_full()`, which keeps the photo's proportions.

**Memory.** At most three photos are in the panel's tree at once.

## 4. Technical notes

- APIs used: `image`, `svg`, `cx.timer.every/after`, `.transition`, `.loop`,
  `.on_drop`, `watchFolder`, `pickFiles`, `exec`, `fs/promises`, `shared`,
  `openOverlay`, `nextCommand`, `notify`.
- The mod runs programs: `explorer`/`open`/`xdg-open` to open the folder, and
  `cmd /c copy` or `cp` to copy picked files from outside the home folder.
  RECIPE.md says so, as herdr.dev asks.
- `herdr-app check mods/photocard` must pass. The look is checked with
  `herdr-app shot`.

## 5. Risks

| Risk | Mitigation |
|---|---|
| `on_size_change` reports window px; mod lengths are logical px | Divide by `settings().zoom`, then check with a screenshot at zoom 1.1. |
| Huge photos use memory (decoded at full size) | Three photos at most in the panel. Thumbnails only while settings is open. |
| `watchFolder` is reclaimed or fails | The panel also re-lists the folder every 60 s. |
| A Herdr update changes the mod API | `herdr-app check` catches it. The type files in `~/.config/herdr-app` are the reference. |
| The app saw the mod before `place` was set, so it won't auto-dock | Install the finished folder in one copy. Otherwise, add the block to a personal layout (see the README). |
