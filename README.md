# Photocard for Herdr

A photo gallery panel for the [Herdr](https://herdr.dev) desktop app. It shows a framed
"photocard" on the right side of your window and changes the photo on its own, with a
slide or fade animation.

![Photocard: the panel and its settings page](preview.png)

- **Your photos:** drop images on the panel, or use **Add photos…** in settings.
- **A slideshow:** every 5 s, 30 s, 1 min or 5 min, or off. Photos go in order or shuffled.
- **A settings page:** the gear on the panel. Changes save as you make them.
- **Hide it when you need the room:** the panel's hide button, or the palette.
- **Follows your theme:** the frame, glow and text use your theme's colors.
- **Sample art included:** it works right after install, and your own photos replace
  the samples.

Requires the Herdr desktop app (`herdr-app`) 0.1.21 or newer.

## Quick start

1. **Install.** Start Herdr, then run the installer for your system (see [Install](#install)):
   ```powershell
   git clone https://github.com/tylerlim/herdr-photocard
   powershell -ExecutionPolicy Bypass -File herdr-photocard\scripts\install.ps1
   ```
   If it asks to switch you to your own copy of the layout, answer **Y**. The built-in
   layouts can't take new panels.
2. **See it.** The panel appears on the right with sample art.
3. **Add your photos.** Drag images onto the panel, or click the **gear**, then
   **Add photos…**. The sample art goes away once you have photos.
4. **Make it yours.** In the gear's settings, choose:
   - how often the photo changes (5 s, 30 s, 1 min, 5 min or Off)
   - Slide, Fade or no animation
   - in order or shuffled
   - the text on the card and the line under it
5. **Need the room?** Click the hide button at the panel's top right. To bring it back,
   press **Ctrl+Shift+P** and run **Photocard: show or hide panel**.

## Install

**Ask your agent.** In Herdr, ask your coding agent to *"add the herdr-photocard mod
from github.com/tylerlim/herdr-photocard"*. The app's own `AGENTS.md` tells agents how
to add shared mods.

**Or run the installer.** Keep Herdr running while you do this:

```powershell
# Windows
git clone https://github.com/tylerlim/herdr-photocard
powershell -ExecutionPolicy Bypass -File herdr-photocard\scripts\install.ps1
```

```sh
# macOS / Linux
git clone https://github.com/tylerlim/herdr-photocard
sh herdr-photocard/scripts/install.sh
```

The installer:
- copies `mods/photocard` into `~/.config/herdr-app/mods/`
- creates your photos folder
- runs `herdr-app check`

The panel appears on the right. Run the installer again to update; your photos are
kept.

> **Herdr's built-in layouts.** The built-in layouts (Herdr, Terminals, Herdr 98) are
> read-only, so a new panel can't dock into them. If one is showing, the installer
> asks whether to switch you to your own copy of it. Ctrl+Shift+L switches back.
>
> To answer in advance, pass `-CopyLayout` or `-NoLayoutCopy` (Windows), or
> `--copy-layout` or `--no-layout-copy` (macOS and Linux).
>
> If you installed by hand and see no panel:
> 1. Run **Duplicate layout** from the palette.
> 2. Delete `~/.config/herdr-app/mods/photocard`.
> 3. Install again.

## Use it

| To… | Do this |
|---|---|
| Add photos | Drop images on the panel or the settings page, or use **gear › Add photos…**, or copy files into `~/.config/herdr-app/photocard/photos/` |
| Remove a photo | **Gear**, then the **×** on its thumbnail (only the gallery's copy is deleted) |
| Next / previous | Click the card or the arrows, or use the palette (Ctrl+Shift+P): *Photocard: next photo* |
| Pause the slideshow | The pause button, or *Photocard: pause or play* |
| Hide or show the panel | The hide button at the panel's top right, or **gear › Panel › Hide panel**. To bring it back, use *Photocard: show or hide panel* in the palette |
| Change timing, animation, fit, glow | **Gear** (*Photocard: settings*) |
| Put text on the card | **Gear › Card text**: for example `IU • LILAC`. Leave it empty for no text |
| Change or remove the line under the card | **Gear › Caption** |

Supported formats: JPG, PNG, WebP, GIF, BMP and SVG.

Photos live in `~/.config/herdr-app/photocard/photos/`, outside the mod folder.
Updating or removing the mod never touches them.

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

## What it can do on your computer

Herdr asks shared mods to say this up front. Photocard:
- **Doesn't use the network.**
- **Reads** your photos folder and the files you pick or drop.
- **Writes** only under `~/.config/herdr-app/photocard/`.
- **Renames** its own block in the shown layout to `photocard` when Herdr gave it a
  random id. It uses the app's `layout.set`, which also saves your current panel sizes
  into the layout file. It hides and shows that block when you ask.
- **Runs** a file manager (`explorer`, `open` or `xdg-open`) for **Open folder**.
- **Runs a copy** (PowerShell on Windows, `cp` elsewhere) when a picked file is outside
  your home folder.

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
2. **Deletes the mod**: `~/.config/herdr-app/mods/photocard`.
3. **Keeps your photos** in `~/.config/herdr-app/photocard/`. Add `-RemovePhotos` (Windows)
   or `--remove-photos` (macOS and Linux) to delete them too.

Any layout copy you made for the panel stays yours: Ctrl+Shift+L switches layouts.
On macOS and Linux the layout step uses Python; without Python, the script says which
layouts still need the `{"mod": "photocard"}` block removed by hand.

## Troubleshooting

- **No panel after installing.** You were on a built-in layout. Follow the steps under
  [Install](#install), or run the installer with `-CopyLayout` / `--copy-layout`.
- **Photos look cropped.** That is **Fill the card**. Choose **Whole photo** in settings to
  see the entire image.
- **A photo doesn't appear.** Check that it is JPG, PNG, WebP, GIF, BMP or SVG, and run
  `herdr-app status` to see any errors.
- **The panel is gone.** It may only be hidden: press **Ctrl+Shift+P** and run
  **Photocard: show or hide panel**.
- **No panel after uninstalling and installing again.** Herdr docks a mod by itself only
  the first time it sees it. Run **Duplicate layout** from the palette, delete
  `~/.config/herdr-app/mods/photocard`, then run the installer again. Or add this block
  to your layout's `children` in `~/.config/herdr-app/layouts/<name>.json`:
  `{ "id": "photocard", "type": "block", "content": { "mod": "photocard" }, "size": { "px": 300 } }`.

## Development

```sh
npm test            # unit tests (node:test): logic.js and slideshow.js
npm run coverage    # with a coverage report (80% line minimum)
```

The mod is plain JavaScript for Herdr's gpui-kit runtime. The type files in
`~/.config/herdr-app` (`herdr.d.ts`, `gpui-kit.d.ts`) describe the API. `RECIPE.md` is
the brief for rebuilding it from scratch, and `docs/` has the plan. See
[CONTRIBUTING.md](CONTRIBUTING.md) to send a change.

## License

MIT. The sample art in `mods/photocard/samples/` is original and under the same license.
