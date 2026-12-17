// Pure helpers with no Herdr imports, so they run (and are tested) anywhere.

const PHOTO_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif", "bmp", "svg"]);
const TEXT_LIMIT = 60;
const MIN_CARD_WIDTH = 60;

export const INTERVALS = ["5", "30", "60", "300", "off"];
export const MOTIONS = ["slide", "fade", "none"];
export const FITS = ["fill", "whole"];
export const ORDERS = ["order", "shuffle"];

export const DEFAULT_SETTINGS = Object.freeze({
  interval: "30",
  motion: "slide",
  fit: "fill",
  order: "order",
  glow: true,
  title: "", // empty: no text on the card
  subtitle: "Official Photocard",
  goal: true,   // the Session goal card under the photo
  cheer: false, // its "cheer points" line
  folder: "",   // a folder whose photos the panel also shows; empty: none
});

// ---------------------------------------------------------------- file names

export function baseName(path) {
  return String(path).split(/[\\/]/).pop() ?? "";
}

/** A PowerShell single-quoted literal: nothing inside is run or expanded. */
export function psLiteral(text) {
  // PowerShell also reads the typographic single quotes as quotes; doubling escapes each.
  return `'${String(text).replace(/['‘’‚‛]/g, (q) => q + q)}'`;
}

/** Which cached photo paths a folder change touched: all of them when the folder itself is listed. */
export function touchedPaths(changed, cached, root) {
  const norm = (p) => String(p).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  if (changed.some((c) => norm(c) === norm(root))) return [...cached];
  const names = new Set(changed.map((c) => baseName(c).toLowerCase()));
  return cached.filter((p) => names.has(baseName(p).toLowerCase()));
}

export function isPhoto(name) {
  const dot = name.lastIndexOf(".");
  return dot > 0 && PHOTO_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

/** Photo names in natural order ("b2" before "b10"), other files dropped. */
export function sortPhotos(names) {
  return names.filter(isPhoto)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
}

// ---------------------------------------------------------------- photo folder

const PATH_LIMIT = 1024;
const ABSOLUTE_PATH = /^(\/|[A-Za-z]:[\\/]|\\\\[^\\/])/;

/** An absolute folder path without trailing separators (a drive or root keeps its own), or "". */
export function cleanFolder(value) {
  if (typeof value !== "string") return "";
  const path = value.trim();
  if (!path || path.length > PATH_LIMIT || /[\x00-\x1f]/.test(path) || !ABSOLUTE_PATH.test(path)) return "";
  const trimmed = path.replace(/[\\/]+$/, "");
  if (/^[A-Za-z]:$/.test(trimmed)) return trimmed + path[2];
  return trimmed || "/";
}

/** Whether `folder` is `root` or inside it, whatever the separators or case. */
export function isInside(folder, root) {
  const norm = (p) => String(p).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const f = norm(folder), r = norm(root);
  return f === r || f.startsWith(`${r}/`);
}

/** `folder` and `name` with one separator between them. */
export function joinPath(folder, name) {
  return /[\\/]$/.test(folder) ? folder + name : `${folder}/${name}`;
}

/**
 * What to copy from the chosen folder and which copies to remove, by name. `source` is null
 * when the folder can't be read: then every copy stays. `changed` names photos a watch saw change.
 */
export function planFolderSync(source, copies, changed = []) {
  if (!Array.isArray(source)) return { copy: [], remove: [] };
  const have = new Set(source.filter(isPhoto));
  const copied = new Set(copies.filter(isPhoto));
  const touched = new Set(changed);
  return {
    copy: sortPhotos([...have].filter((name) => !copied.has(name) || touched.has(name))),
    remove: sortPhotos([...copied].filter((name) => !have.has(name))),
  };
}

/** The photos directly in `folder` among a watch's changed paths. The folder itself names none. */
export function changedPhotoNames(changed, folder) {
  const norm = (p) => p.replace(/\/+$/, "").toLowerCase();
  const root = norm(String(folder).replace(/\\/g, "/"));
  const names = changed.map((c) => String(c).replace(/\\/g, "/")).filter((path) => {
    const cut = path.lastIndexOf("/");
    return cut >= 0 && norm(path.slice(0, cut)) === root && isPhoto(path.slice(cut + 1));
  });
  return [...new Set(names.map(baseName))];
}

/** `name`, or `stem (n).ext` when taken (case-insensitive). Records the result in `taken`. */
export function freeName(name, taken) {
  const dot = name.lastIndexOf(".");
  const stem = name.slice(0, dot), ext = name.slice(dot);
  let candidate = name;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${stem} (${n})${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

// ---------------------------------------------------------------- settings

const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
const cleanText = (value, fallback) =>
  typeof value === "string" ? value.trim().slice(0, TEXT_LIMIT) : fallback;

/** Saved settings with every field validated; anything unknown falls back to its default. */
export function normalizeSettings(saved) {
  const s = saved && typeof saved === "object" ? saved : {};
  const d = DEFAULT_SETTINGS;
  return {
    interval: oneOf(s.interval, INTERVALS, d.interval),
    motion: oneOf(s.motion, MOTIONS, d.motion),
    fit: oneOf(s.fit, FITS, d.fit),
    order: oneOf(s.order, ORDERS, d.order),
    glow: typeof s.glow === "boolean" ? s.glow : d.glow,
    title: cleanText(s.title, d.title),
    subtitle: cleanText(s.subtitle, d.subtitle),
    goal: typeof s.goal === "boolean" ? s.goal : d.goal,
    cheer: typeof s.cheer === "boolean" ? s.cheer : d.cheer,
    folder: cleanFolder(s.folder),
  };
}

/** Milliseconds between photos, or null for manual only. */
export function intervalMs(value) {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

export function intervalLabel(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return "manual";
  if (seconds < 60) return `every ${seconds} s`;
  return seconds === 60 ? "every minute" : `every ${seconds / 60} min`;
}

// ---------------------------------------------------------------- order

/** The photo after `index`: the next one, or a random other one when shuffling 3+. */
export function pickUpcoming(index, count, shuffle, random = Math.random) {
  if (count < 2) return null;
  if (!shuffle || count === 2) return (index + 1) % count;
  const others = [];
  for (let i = 0; i < count; i++) if (i !== index) others.push(i);
  return others[Math.min(others.length - 1, Math.floor(random() * others.length))];
}

export function prevIndex(index, count) {
  return count < 2 ? null : (index - 1 + count) % count;
}

/**
 * Which photos to draw and where. Slide keeps the neighbours just outside the card
 * so a change animates `left`; fade draws the outgoing photo on top fading to 0.
 */
export function placements({ index, outgoing, direction, upcoming, previous, motion, width }) {
  const items = [];
  const place = (i, left, opacity) => {
    if (i === null || i === undefined || items.some((x) => x.i === i)) return;
    items.push({ i, left, opacity });
  };
  place(index, 0, 1);
  if (motion === "slide") {
    if (outgoing !== null) place(outgoing, -direction * width, 1);
    place(upcoming, width, 1);
    place(previous, -width, 1);
  } else if (motion === "fade" && outgoing !== null) {
    place(outgoing, 0, 0);
  }
  return items;
}

// ---------------------------------------------------------------- geometry

/** The card's size inside a panel, keeping `ratio` (height / width). Zero when it can't fit. */
// ---------------------------------------------------------------- folding

/** Folded, the panel is a strip as wide as Herdr's folded sidebar. */
export const RAIL_WIDTH = 44;
const RAIL_BELOW = 160; // like Herdr's sidebar mods: narrower than this draws the compact rail
const UNFOLD_DEFAULT = 300;
const UNFOLD_MIN = 200;
const UNFOLD_MAX = 640;

/** True when the panel is narrow enough for the rail (0 = not measured yet). */
export function isRail(width) {
  return width > 0 && width < RAIL_BELOW;
}

/** The width to unfold to: the last full width, kept within sensible limits. */
export function unfoldWidth(saved) {
  const width = Number(saved);
  if (!Number.isFinite(width) || width <= 0) return UNFOLD_DEFAULT;
  return Math.min(UNFOLD_MAX, Math.max(UNFOLD_MIN, Math.round(width)));
}

export function cardSize(panelWidth, panelHeight, { header, pad, caption, ratio }) {
  const room = panelHeight - header - caption - pad * 2;
  const width = Math.floor(Math.min(panelWidth - pad * 2, room / ratio));
  if (!(width >= MIN_CARD_WIDTH)) return { width: 0, height: 0 };
  return { width, height: Math.round(width * ratio) };
}

/** An image size scaled to cover `box`, centered (offsets are negative where it overflows). */
export function coverBox(image, box) {
  const scale = Math.max(box.width / image.width, box.height / image.height);
  const width = image.width * scale, height = image.height * scale;
  return { width, height, left: (box.width - width) / 2, top: (box.height - height) / 2 };
}

// ---------------------------------------------------------------- image size

const be16 = (b, i) => (b[i] << 8) | b[i + 1];
const le16 = (b, i) => b[i] | (b[i + 1] << 8);
const be32 = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const le32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24));
const le24 = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));

const sized = (width, height) => (width > 0 && height > 0 ? { width, height } : null);

/** Pixel size from a file's header: PNG, GIF, BMP, WebP, JPEG or SVG. Null if unknown. */
export function imageSize(b) {
  if (!b || b.length < 30) return null;
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG") return sized(be32(b, 16), be32(b, 20));
  if (ascii(b, 0, 4) === "GIF8") return sized(le16(b, 6), le16(b, 8));
  if (ascii(b, 0, 2) === "BM") return sized(le32(b, 18), Math.abs(le32(b, 22)));
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return webpSize(b);
  if (b[0] === 0xff && b[1] === 0xd8) return jpegSize(b);
  return svgSize(b);
}

function webpSize(b) {
  const chunk = ascii(b, 12, 4);
  if (chunk === "VP8 ") return sized(le16(b, 26) & 0x3fff, le16(b, 28) & 0x3fff);
  if (chunk === "VP8L") {
    const b0 = b[21], b1 = b[22], b2 = b[23], b3 = b[24];
    return sized(1 + (((b1 & 0x3f) << 8) | b0), 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)));
  }
  if (chunk === "VP8X") return sized(1 + le24(b, 24), 1 + le24(b, 27));
  return null;
}

function jpegSize(b) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    // SOF0..SOF15 carry the size; C4 (DHT), C8 (JPG) and CC (DAC) share the range but don't.
    const frame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (frame) return sized(be16(b, i + 7), be16(b, i + 5));
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    i += 2 + be16(b, i + 2);
  }
  return null;
}

const SVG_NUMBER = "([0-9]*\\.?[0-9]+)";

function svgSize(b) {
  const head = ascii(b, 0, Math.min(b.length, 4096));
  const start = head.indexOf("<svg");
  if (start < 0) return null;
  const end = head.indexOf(">", start);
  const tag = head.slice(start, end < 0 ? head.length : end);
  const attr = (name) => {
    const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*["']\\s*${SVG_NUMBER}\\s*(px)?\\s*["']`));
    return m ? Number(m[1]) : null;
  };
  const width = attr("width"), height = attr("height");
  if (width && height) return sized(width, height);
  const box = tag.match(/\sviewBox\s*=\s*["']\s*([-0-9.eE]+)[\s,]+([-0-9.eE]+)[\s,]+([0-9.eE]+)[\s,]+([0-9.eE]+)\s*["']/);
  return box ? sized(Number(box[3]), Number(box[4])) : null;
}

// ---------------------------------------------------------------- layout

// Herdr names a block it docks with a long random hex id; anything else was chosen by someone.
const GENERATED_ID = /^[a-z]?[0-9a-f]{16,}$/i;

/**
 * Whether and how to give the one block showing `mod` the id `id`, so commands can name it.
 * { status, current, layout? }: "rename" (with a renamed copy of the tree), "named" (already
 * done), "absent" (not docked), or "skip" (several copies, the id is taken, the current id
 * was chosen by someone, or something else in the layout refers to it).
 */
export function planBlockId(tree, mod, id) {
  const blocks = [];
  let taken = false;
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (node.content?.mod === mod) blocks.push(node);
    else if (node.id === id) taken = true;
    Object.values(node).forEach(visit);
  };
  visit(tree);
  if (!blocks.length) return { status: "absent", current: null };
  if (blocks.length > 1) return { status: "skip", current: null };
  const target = blocks[0];
  const current = target.id ?? null;
  if (current === id) return { status: "named", current };
  // An option patch or a stack's "active" names nodes by id: renaming would break them.
  const mentions = JSON.stringify(tree).split(JSON.stringify(String(current))).length - 1;
  if (taken || !GENERATED_ID.test(String(current)) || mentions > 1) return { status: "skip", current };
  const copy = (node) => {
    if (Array.isArray(node)) return node.map(copy);
    if (!node || typeof node !== "object") return node;
    const out = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, copy(v)]));
    return node === target ? { ...out, id } : out;
  };
  return { status: "rename", current, layout: copy(tree) };
}
