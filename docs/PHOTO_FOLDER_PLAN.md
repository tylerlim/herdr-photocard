# Photo folder: plan

Branch `feat/photo-folder`, target: the release after 0.2.0.

## Product

People want the panel to show the photos they already keep somewhere, for example
`~/Pictures/IU`, without adding them one by one.

- **Settings › Photos › Folder:** **Choose folder…** picks a folder, **Unlink** stops using it (nothing in the folder is deleted).
- The panel shows that folder's photos, plus any photos added through the gallery.
- Adding, removing or editing a photo in the folder shows up on the panel.
- Photos from the folder have no **×** in settings: remove them in the folder.
- With no folder chosen, nothing changes.

**Not in scope:**
- photos in subfolders (only the folder's own files)
- more than one folder
- folders on other machines

## Facts this rests on

Checked against herdr-app 0.1.21 (`AGENTS.md`, `herdr.d.ts`) on 2026-12-17.

- `image()` loads only from the app folder (`~/.config/herdr-app`). So the panel can't
  show a file in the person's folder directly: it shows a copy.
- `fs` reads only inside the home folder and writes only under the app folder. The
  gallery already copies picked files from other drives with the system copy
  (`copyInto` in `photos.js`). Listing a folder outside the home folder needs the same
  fallback.
- `pickFolder({ prompt })` is the system folder picker. It resolves with the folder or
  null.
- `watchFolder(dir)` works on any local folder. It resolves with the changed paths, or
  the folder itself when everything should be refreshed. It can be refused (on Linux,
  trees over 4096 folders; at most 64 watched folders), so a timer fallback is needed.
- There is no `fs.stat`, so changes are found by name, plus the paths a watch reports.

## Design

| Part | Where |
|---|---|
| `folder` setting (an absolute path, or empty) | `logic.js` `normalizeSettings` / `cleanFolder` |
| What to copy and remove (pure) | `logic.js` `planFolderSync` |
| Which photos a watch touched (pure) | `logic.js` `changedPhotoNames` |
| Listing, copying, removing | `photos.js` `syncFolder` |
| Running the sync and watching the folder | `panel.js` (only the live panel syncs) |
| Folder row, no **×** on folder photos | `settings.js` |

- Copies go to `photocard/folder/`, apart from `photocard/photos/`, so stopping or
  changing the folder never touches photos added through the gallery.
- Sync by name: copy what the folder has and the copies don't, plus whatever a watch
  reported as changed. Remove copies the folder no longer has.
- If the folder can't be read (a drive that isn't plugged in), keep the copies and say
  so once. An empty folder and an unreadable one are different.
- The panel syncs when the setting changes, when the folder's watch fires, and every
  60 s while a watch is refused.
- The settings page watches `photocard/`, so its grid follows both folders.

**Known limits:** a photo edited while Herdr is closed keeps its old copy until it is
renamed or the folder is chosen again. The copies use disk space like the originals.

## Tasks

1. Tests first for `cleanFolder`, `normalizeSettings`, `planFolderSync` and
   `changedPhotoNames` (RED), then the helpers (GREEN).
2. `photos.js`: copies folder, `listGallery` with folder photos, `syncFolder`,
   `listFolder` with the system fallback, `pickSourceFolder`.
3. `panel.js`: sync on setting change, watch the folder, timer fallback.
4. `settings.js`: Folder row, no **×** on folder photos, watch `photocard/`.
5. README (Use it, What it can do on your computer), RECIPE, CHANGELOG.
6. `npm test`, `npm run coverage`, `herdr-app check`.
