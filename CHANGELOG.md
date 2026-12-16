# Changelog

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
