// The photo files. Your photos live in ~/.config/herdr-app/photocard/photos/, outside the
// mod folder, so updating the mod never touches them and adding one doesn't reload the mod.
// image() loads only from the app folder, so added photos are copied in, and so are the
// photos of the folder chosen in settings (into photocard/folder/, kept in step with it).

import * as fs from "fs/promises";
import { appHome, exec, notify, pickFiles, pickFolder, window } from "herdr";
import { baseName, freeName, imageSize, isPhoto, joinPath, planFolderSync, psLiteral, sortPhotos } from "./logic.js";

export const PHOTO_FOLDER = "photocard/photos";
export const FOLDER_COPIES = "photocard/folder";
const GALLERY_ROOT = "photocard";
const SAMPLE_FOLDER = "mods/photocard/samples";
const SOURCE_MARKER = ".source"; // in FOLDER_COPIES: the folder the copies came from

// Adds run one after another, so two drops at once can't pick the same free name.
let adding = Promise.resolve();
// Syncs run one after another, so a watch and a setting change can't copy over each other.
let syncing = Promise.resolve();

export function photoDir() {
  return `${appHome()}/${PHOTO_FOLDER}`;
}

/** Holds both photo folders (and the goal files): the settings page watches it. */
export function galleryDir() {
  return `${appHome()}/${GALLERY_ROOT}`;
}

function copiesDir() {
  return `${appHome()}/${FOLDER_COPIES}`;
}

export function onWindows() {
  return window()?.platform === "windows" || /^[A-Za-z]:[\\/]/.test(appHome());
}

async function names(folder) {
  try {
    return sortPhotos(await fs.readdir(`${appHome()}/${folder}`));
  } catch {
    return [];
  }
}

async function photosIn(folder, kind) {
  return (await names(folder)).map((name) => ({
    name, path: `${folder}/${name}`, sample: kind === "sample", linked: kind === "linked",
  }));
}

/**
 * The chosen folder's photos (`linked`), then the ones added here, or the sample art while
 * there are none: [{ name, path, sample, linked }].
 */
export async function listGallery() {
  const own = [...(await photosIn(FOLDER_COPIES, "linked")), ...(await photosIn(PHOTO_FOLDER, "added"))];
  return own.length ? own : photosIn(SAMPLE_FOLDER, "sample");
}

export async function ensureFolder() {
  if (!(await fs.exists(photoDir()))) await fs.mkdir(photoDir(), { recursive: true });
}

async function copyInto(source, target) {
  try {
    await fs.writeFile(target, await fs.readFile(source));
  } catch (error) {
    // fs reads only inside the home folder; the system copy reaches other drives.
    // Not cmd.exe: it runs & | ^ % found in file names. A PowerShell literal is inert.
    const win = (p) => psLiteral(p.replace(/\//g, "\\"));
    const result = onWindows()
      ? await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command",
        `[System.IO.File]::Copy(${win(source)}, ${win(target)}, $true)`])
      : await exec("cp", ["-f", "--", source, target]);
    if (result.code !== 0) throw new Error((result.stderr || result.stdout || String(error)).trim());
  }
}

/** Copies image files into the gallery. Returns the new names and what was skipped or failed. */
export function addPhotos(paths) {
  const run = adding.then(() => addNow(paths));
  adding = run.catch(() => {});
  return run;
}

async function addNow(paths) {
  await ensureFolder();
  const added = [], skipped = [], failed = [];
  for (const path of paths ?? []) {
    const name = baseName(path);
    if (!isPhoto(name)) { skipped.push(name); continue; }
    try {
      const target = await freeTarget(name);
      await copyInto(path, `${photoDir()}/${target}`);
      added.push(target);
    } catch (error) {
      failed.push(`${name}: ${error?.message ?? error}`);
    }
  }
  return { added, skipped, failed };
}

/**
 * A name nothing in the folder uses. The folder is read for every file, and the name checked
 * once more just before use: the panel and the settings page are separate copies of this mod.
 */
async function freeTarget(name) {
  const taken = new Set((await fs.readdir(photoDir())).map((n) => n.toLowerCase())); // throws: never guess
  for (;;) {
    const target = freeName(name, taken);
    if (!(await fs.exists(`${photoDir()}/${target}`))) return target;
    taken.add(target.toLowerCase());
  }
}

/** The system file picker, then addPhotos. Null when cancelled. Reports the result. */
export async function pickAndAdd() {
  let files;
  try {
    files = await pickFiles({ prompt: "Add", multiple: true });
  } catch (error) {
    notify({ title: "Couldn't open the file picker", body: String(error?.message ?? error), level: "error" });
    return null;
  }
  if (!files?.length) return null;
  const result = await addPhotos(files);
  reportAdded(result);
  return result;
}

export function reportAdded({ added, skipped, failed }) {
  if (failed.length) {
    notify({ title: "Some photos weren't added", body: failed.join("\n"), level: "error" });
  } else if (skipped.length && !added.length) {
    notify({ title: "No photos added", body: "Use JPG, PNG, WebP, GIF, BMP or SVG files.", level: "warning" });
  } else if (added.length) {
    const body = skipped.length ? `Skipped ${skipped.length} file(s) that aren't images.` : undefined;
    notify({ title: `Added ${added.length} photo${added.length === 1 ? "" : "s"}`, body, level: "success", timeout: 3000 });
  }
}

/** Deletes the gallery's copy; the file it was added from stays where it was. */
export async function removePhoto(name) {
  if (!isPhoto(name) || baseName(name) !== name) throw new Error(`Not a gallery photo: ${name}`);
  await fs.unlink(`${photoDir()}/${name}`);
}

// ------------------------------------------------------------ the chosen folder

/** The system folder picker. Null when cancelled. */
export async function pickSourceFolder() {
  try {
    return await pickFolder({ prompt: "Use folder" });
  } catch (error) {
    notify({ title: "Couldn't open the folder picker", body: String(error?.message ?? error), level: "error" });
    return null;
  }
}

/** Names of the files directly in `folder`. Throws when it can't be read. */
async function listFolder(folder) {
  try {
    return await fs.readdir(folder);
  } catch (error) {
    // fs reads only inside the home folder; the system lists other drives.
    const script = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; " +
      `[System.IO.Directory]::GetFiles(${psLiteral(folder.replace(/\//g, "\\"))}) | ForEach-Object { [System.IO.Path]::GetFileName($_) }`;
    const result = onWindows()
      ? await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", script])
      : await exec("ls", ["-1A", "--", folder]);
    if (result.code !== 0) throw new Error((result.stderr || result.stdout || String(error)).trim());
    return result.stdout.split(/\r?\n/).filter(Boolean);
  }
}

/**
 * Brings the copies in line with `folder` ("" removes them all). `changed` names photos to copy
 * again. Returns what was copied, removed or failed, and `unreadable` when the folder can't be
 * read (its copies then stay).
 */
export function syncFolder(folder, changed = []) {
  const run = syncing.then(() => syncNow(folder, changed));
  syncing = run.catch(() => {});
  return run;
}

async function syncNow(folder, changed) {
  const dir = copiesDir();
  if (!(await fs.exists(dir))) {
    if (!folder) return { copied: [], removed: [], failed: [], unreadable: null }; // never used one
    await fs.mkdir(dir, { recursive: true });
  }
  let source = [], unreadable = null;
  if (folder) {
    try {
      source = await listFolder(folder);
    } catch (error) {
      source = null;
      unreadable = String(error?.message ?? error);
    }
  }
  // Copies from another folder can share names with this one's photos: copy every photo again.
  const marker = `${dir}/${SOURCE_MARKER}`;
  const from = await fs.readFile(marker, "utf8").catch(() => "");
  const plan = planFolderSync(source, await fs.readdir(dir), from === folder ? changed : source ?? []);
  const copied = [], removed = [], failed = [];
  for (const name of plan.copy) {
    try {
      await copyInto(joinPath(folder, name), `${dir}/${name}`);
      copied.push(name);
    } catch (error) {
      failed.push(`${name}: ${error?.message ?? error}`);
    }
  }
  for (const name of plan.remove) {
    try {
      await fs.unlink(`${dir}/${name}`);
      removed.push(name);
    } catch (error) {
      failed.push(`${name}: ${error?.message ?? error}`);
    }
  }
  if (!unreadable && from !== folder) await fs.writeFile(marker, folder);
  return { copied, removed, failed, unreadable };
}

export async function openFolder() {
  await ensureFolder();
  const dir = photoDir();
  if (onWindows()) await exec("explorer", [dir.replace(/\//g, "\\")]); // explorer exits 1 even when it opens
  else if (window()?.platform === "macos") await exec("open", [dir]);
  else await exec("xdg-open", [dir]);
}

/** Pixel size of a gallery file (path relative to the app folder), or null. */
export async function readSize(path) {
  try {
    return imageSize(await fs.readFile(`${appHome()}/${path}`));
  } catch {
    return null;
  }
}
