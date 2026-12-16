import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  baseName, cardSize, coverBox, freeName, imageSize, intervalLabel, intervalMs, isPhoto,
  normalizeSettings, pickUpcoming, placements, prevIndex, planBlockId, psLiteral, sortPhotos, touchedPaths, DEFAULT_SETTINGS,
  RAIL_WIDTH, isRail, unfoldWidth,
} from "../mods/photocard/logic.js";

const bytes = (...parts) => Uint8Array.from(parts.flat());
const text = (s) => [...s].map((c) => c.charCodeAt(0));
const be16 = (n) => [(n >> 8) & 0xff, n & 0xff];
const le16 = (n) => [n & 0xff, (n >> 8) & 0xff];
const be32 = (n) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const le32 = (n) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const le24 = (n) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff];
const pad = (n) => new Array(n).fill(0);

describe("file names", () => {
  test("isPhoto accepts image extensions in any case", () => {
    for (const name of ["a.jpg", "b.JPEG", "c.png", "d.webp", "e.gif", "f.bmp", "g.svg"]) assert.equal(isPhoto(name), true, name);
  });

  test("isPhoto rejects other files, dotfiles and names without an extension", () => {
    for (const name of ["notes.txt", ".png", "photo", "archive.png.zip", ""]) assert.equal(isPhoto(name), false, name);
  });

  test("baseName handles both slash styles", () => {
    assert.equal(baseName("C:\\Users\\me\\Pictures\\a b.jpg"), "a b.jpg");
    assert.equal(baseName("/home/me/pic.png"), "pic.png");
    assert.equal(baseName("plain.gif"), "plain.gif");
  });

  test("freeName keeps a free name and numbers a taken one, ignoring case", () => {
    const taken = new Set(["iu.png", "iu (2).png"]);
    assert.equal(freeName("new.png", taken), "new.png");
    assert.equal(freeName("IU.png", taken), "IU (3).png");
    assert.ok(taken.has("iu (3).png"));
    assert.ok(taken.has("new.png"));
  });

  test("sortPhotos drops non-images and sorts naturally", () => {
    assert.deepEqual(sortPhotos(["b10.png", "readme.md", "b2.png", "A1.jpg"]), ["A1.jpg", "b2.png", "b10.png"]);
  });
});

describe("imageSize", () => {
  test("PNG", () => {
    const png = bytes([0x89], text("PNG\r\n\x1a\n"), be32(13), text("IHDR"), be32(1080), be32(1350), pad(8));
    assert.deepEqual(imageSize(png), { width: 1080, height: 1350 });
  });

  test("GIF", () => {
    assert.deepEqual(imageSize(bytes(text("GIF89a"), le16(320), le16(240), pad(30))), { width: 320, height: 240 });
  });

  test("BMP, including a top-down (negative) height", () => {
    const bmp = (h) => bytes(text("BM"), pad(16), le32(640), le32(h), pad(8));
    assert.deepEqual(imageSize(bmp(480)), { width: 640, height: 480 });
    assert.deepEqual(imageSize(bmp(-480 >>> 0)), { width: 640, height: 480 });
  });

  test("WebP lossy, lossless and extended", () => {
    const riff = (chunk, body) => bytes(text("RIFF"), pad(4), text("WEBP"), text(chunk), body);
    assert.deepEqual(imageSize(riff("VP8 ", [...pad(10), ...le16(800), ...le16(600), ...pad(4)])), { width: 800, height: 600 });
    // VP8L packs width-1 and height-1 as 14-bit fields after a 0x2f signature byte.
    const w = 1000 - 1, h = 700 - 1, packed = (w | (h << 14)) >>> 0;
    assert.deepEqual(imageSize(riff("VP8L", [...pad(4), 0x2f, ...le32(packed), ...pad(8)])), { width: 1000, height: 700 });
    assert.deepEqual(imageSize(riff("VP8X", [...pad(8), ...le24(1919), ...le24(1079), ...pad(4)])), { width: 1920, height: 1080 });
  });

  test("JPEG skips segments before the frame header", () => {
    const app0 = [0xff, 0xe0, ...be16(16), ...pad(14)];
    const sof0 = [0xff, 0xc0, ...be16(17), 8, ...be16(1530), ...be16(2720), ...pad(12)];
    assert.deepEqual(imageSize(bytes([0xff, 0xd8], app0, sof0)), { width: 2720, height: 1530 });
  });

  test("JPEG does not mistake a Huffman table (C4) for a frame", () => {
    const dht = [0xff, 0xc4, ...be16(6), ...pad(4)];
    const sof2 = [0xff, 0xc2, ...be16(17), 8, ...be16(100), ...be16(200), ...pad(12)];
    assert.deepEqual(imageSize(bytes([0xff, 0xd8], dht, sof2)), { width: 200, height: 100 });
  });

  test("SVG from width/height, else from viewBox", () => {
    const svg = (attrs) => bytes(text(`<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" ${attrs}></svg>`));
    assert.deepEqual(imageSize(svg('width="300px" height="420"')), { width: 300, height: 420 });
    assert.deepEqual(imageSize(svg('viewBox="0 0 600 840"')), { width: 600, height: 840 });
    assert.deepEqual(imageSize(svg('width="100%" viewBox="0,0,5.5,8.5"')), { width: 5.5, height: 8.5 });
  });

  test("unknown, truncated or zero-sized data gives null", () => {
    assert.equal(imageSize(bytes(text("hello world, not an image at all!"))), null);
    assert.equal(imageSize(bytes([0x89, 0x50])), null);
    assert.equal(imageSize(bytes(text("GIF89a"), le16(0), le16(10), pad(30))), null);
    assert.equal(imageSize(bytes([0xff, 0xd8], pad(40))), null);
  });
});

describe("timing", () => {
  test("intervalMs converts seconds and treats off as manual", () => {
    assert.equal(intervalMs("5"), 5000);
    assert.equal(intervalMs("300"), 300000);
    assert.equal(intervalMs("off"), null);
    assert.equal(intervalMs("0"), null);
  });

  test("intervalLabel reads naturally", () => {
    assert.equal(intervalLabel("5"), "every 5 s");
    assert.equal(intervalLabel("60"), "every minute");
    assert.equal(intervalLabel("300"), "every 5 min");
    assert.equal(intervalLabel("off"), "manual");
  });
});

describe("order", () => {
  test("pickUpcoming goes to the next photo and wraps", () => {
    assert.equal(pickUpcoming(0, 3, false), 1);
    assert.equal(pickUpcoming(2, 3, false), 0);
    assert.equal(pickUpcoming(0, 1, false), null);
    assert.equal(pickUpcoming(0, 0, true), null);
  });

  test("pickUpcoming in shuffle picks among the other photos", () => {
    // Candidates for index 1 of 4 are [0, 2, 3]; 0.3 * 3 picks the first.
    assert.equal(pickUpcoming(1, 4, true, () => 0.3), 0);
  });

  test("pickUpcoming in shuffle covers every other photo", () => {
    const seen = new Set();
    for (const r of [0, 0.34, 0.67, 0.99]) seen.add(pickUpcoming(1, 4, true, () => r));
    assert.ok(!seen.has(1));
    assert.deepEqual([...seen].sort(), [0, 2, 3]);
  });

  test("pickUpcoming with two photos just alternates", () => {
    assert.equal(pickUpcoming(0, 2, true, () => 0.9), 1);
    assert.equal(pickUpcoming(1, 2, true, () => 0.1), 0);
  });

  test("prevIndex wraps backwards", () => {
    assert.equal(prevIndex(0, 4), 3);
    assert.equal(prevIndex(2, 4), 1);
    assert.equal(prevIndex(0, 1), null);
  });
});

describe("placements", () => {
  const base = { index: 1, outgoing: null, direction: 1, upcoming: 2, previous: 0, width: 200 };

  test("slide at rest shows previous, current and next side by side", () => {
    assert.deepEqual(placements({ ...base, motion: "slide" }), [
      { i: 1, left: 0, opacity: 1 },
      { i: 2, left: 200, opacity: 1 },
      { i: 0, left: -200, opacity: 1 },
    ]);
  });

  test("slide moving forward sends the outgoing photo left", () => {
    const out = placements({ ...base, motion: "slide", index: 2, outgoing: 1, upcoming: 0, previous: 1 });
    assert.deepEqual(out, [
      { i: 2, left: 0, opacity: 1 },
      { i: 1, left: -200, opacity: 1 },
      { i: 0, left: 200, opacity: 1 },
    ]);
  });

  test("slide moving back sends the outgoing photo right", () => {
    const out = placements({ ...base, motion: "slide", index: 0, outgoing: 1, direction: -1, upcoming: 1, previous: 2 });
    assert.deepEqual(out, [
      { i: 0, left: 0, opacity: 1 },
      { i: 1, left: 200, opacity: 1 },
      { i: 2, left: -200, opacity: 1 },
    ]);
  });

  test("fade draws the outgoing photo last, fading out", () => {
    assert.deepEqual(placements({ ...base, motion: "fade", outgoing: 0 }), [
      { i: 1, left: 0, opacity: 1 },
      { i: 0, left: 0, opacity: 0 },
    ]);
  });

  test("fade and none at rest show only the current photo", () => {
    assert.deepEqual(placements({ ...base, motion: "fade" }), [{ i: 1, left: 0, opacity: 1 }]);
    assert.deepEqual(placements({ ...base, motion: "none", outgoing: 0 }), [{ i: 1, left: 0, opacity: 1 }]);
  });

  test("a single photo has nothing beside it", () => {
    assert.deepEqual(placements({ index: 0, outgoing: null, direction: 1, upcoming: null, previous: null, width: 200, motion: "slide" }),
      [{ i: 0, left: 0, opacity: 1 }]);
  });
});

describe("geometry", () => {
  test("cardSize keeps the photocard ratio and fits the narrower side", () => {
    const metrics = { header: 46, pad: 14, caption: 60, ratio: 1.4 };
    // Width-bound: 300 - 2*14 = 272 wide.
    assert.deepEqual(cardSize(300, 1000, metrics), { width: 272, height: 381 });
    // Height-bound: 400 - 46 - 60 - 28 = 266 of room.
    assert.deepEqual(cardSize(300, 400, metrics), { width: 190, height: 266 });
  });

  test("cardSize is zero before the panel has a size or when it is too small", () => {
    const metrics = { header: 46, pad: 14, caption: 60, ratio: 1.4 };
    assert.deepEqual(cardSize(0, 0, metrics), { width: 0, height: 0 });
    assert.deepEqual(cardSize(300, 180, metrics), { width: 0, height: 0 });
  });

  test("coverBox fills the box and centers the overflow", () => {
    assert.deepEqual(coverBox({ width: 2000, height: 1000 }, { width: 100, height: 100 }),
      { width: 200, height: 100, left: -50, top: 0 });
    assert.deepEqual(coverBox({ width: 500, height: 1000 }, { width: 100, height: 100 }),
      { width: 100, height: 200, left: 0, top: -50 });
  });
});

describe("normalizeSettings", () => {
  test("missing or broken values fall back to defaults", () => {
    assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
    assert.equal(DEFAULT_SETTINGS.title, "", "no text on the card until you add some");
    assert.deepEqual(normalizeSettings({ interval: "7", motion: "spin", fit: 3, order: null, glow: "yes" }), DEFAULT_SETTINGS);
  });

  test("valid values are kept and text is trimmed and capped", () => {
    const out = normalizeSettings({ interval: "5", motion: "fade", fit: "whole", order: "shuffle", glow: false,
      title: "  My • Card  ", subtitle: "x".repeat(200) });
    assert.equal(out.interval, "5");
    assert.equal(out.motion, "fade");
    assert.equal(out.fit, "whole");
    assert.equal(out.order, "shuffle");
    assert.equal(out.glow, false);
    assert.equal(out.title, "My • Card");
    assert.equal(out.subtitle.length, 60);
  });

  test("empty text is allowed (it hides the line)", () => {
    assert.equal(normalizeSettings({ title: "   " }).title, "");
  });

  test("the session goal card is on and cheer points are off by default", () => {
    assert.equal(DEFAULT_SETTINGS.goal, true);
    assert.equal(DEFAULT_SETTINGS.cheer, false);
    assert.deepEqual(normalizeSettings({ goal: "no", cheer: 1 }), DEFAULT_SETTINGS);
    const out = normalizeSettings({ goal: false, cheer: true });
    assert.equal(out.goal, false);
    assert.equal(out.cheer, true);
  });
});

describe("psLiteral", () => {
  test("wraps text in single quotes, so $, &, %, ^ and backticks stay literal", () => {
    assert.equal(psLiteral("D:\\x\\a&calc&%PATH%^$env:x`.png"), "'D:\\x\\a&calc&%PATH%^$env:x`.png'");
  });

  test("doubles every quote PowerShell reads as a single quote", () => {
    assert.equal(psLiteral("it's"), "'it''s'");
    assert.equal(psLiteral("a\u2018b\u2019c\u201Ad\u201Be"), "'a\u2018\u2018b\u2019\u2019c\u201A\u201Ad\u201B\u201Be'");
  });
});

describe("touchedPaths", () => {
  const root = "C:/home/.config/herdr-app/photocard/photos";
  const cached = ["photocard/photos/a.png", "photocard/photos/B.jpg", "photocard/photos/c.webp"];

  test("only the cached photos a change names", () => {
    assert.deepEqual(touchedPaths(["C:\\home\\.config\\herdr-app\\photocard\\photos\\b.jpg"], cached, root),
      ["photocard/photos/B.jpg"]);
  });

  test("everything when the folder itself is in the batch", () => {
    assert.deepEqual(touchedPaths([`${root}/`], cached, root), cached);
    assert.deepEqual(touchedPaths(["c:\\home\\.config\\herdr-app\\photocard\\photos"], cached, root), cached);
  });

  test("nothing for unrelated files", () => {
    assert.deepEqual(touchedPaths([`${root}/notes.txt`], cached, root), []);
    assert.deepEqual(touchedPaths([], cached, root), []);
  });
});

describe("planBlockId", () => {
  const GEN = "b2ce6de0d31ac67a71b673e0a2a3c84e0"; // the shape Herdr gives a docked block
  const block = (id, mod) => ({ id, type: "block", content: { mod }, size: { px: 300 } });
  const tree = (...children) => ({ id: "root", type: "row", options: { x: 1 }, children: [block("sidebar", "spaces"), ...children] });

  test("renames the mod's one block from a generated id, leaving the input untouched", () => {
    const before = tree(block(GEN, "photocard"));
    const snapshot = JSON.stringify(before);
    const plan = planBlockId(before, "photocard", "photocard");
    assert.equal(plan.status, "rename");
    assert.equal(plan.current, GEN);
    assert.equal(plan.layout.children[1].id, "photocard");
    assert.deepEqual(plan.layout.children[1].size, { px: 300 });
    assert.equal(plan.layout.children[0].id, "sidebar");
    assert.deepEqual(plan.layout.options, { x: 1 });
    assert.equal(JSON.stringify(before), snapshot);
  });

  test("finds the block anywhere in the tree", () => {
    const nested = { id: "root", type: "row", children: [{ id: "col", type: "column", children: [block(GEN, "photocard"), block("y", "agents")] }] };
    assert.equal(planBlockId(nested, "photocard", "photocard").layout.children[0].children[0].id, "photocard");
  });

  test("already named, or not docked yet", () => {
    assert.deepEqual(planBlockId(tree(block("photocard", "photocard")), "photocard", "photocard"), { status: "named", current: "photocard" });
    assert.deepEqual(planBlockId(tree(), "photocard", "photocard"), { status: "absent", current: null });
    assert.deepEqual(planBlockId(null, "photocard", "photocard"), { status: "absent", current: null });
  });

  test("leaves ids alone when renaming could surprise someone", () => {
    const skip = (t) => planBlockId(t, "photocard", "photocard");
    assert.deepEqual(skip(tree(block("side", "photocard"))), { status: "skip", current: "side" }, "a name the person chose");
    assert.equal(skip(tree(block(GEN, "photocard"), block("photocard", "agents"))).status, "skip", "id taken");
    assert.deepEqual(skip(tree(block(GEN, "photocard"), block("b" + "1".repeat(32), "photocard"))), { status: "skip", current: null }, "two copies");
    const optioned = { ...tree(block(GEN, "photocard")), options: { wide: { kind: "switch", set: { on: { [GEN]: { hidden: true } } } } } };
    assert.equal(skip(optioned).status, "skip", "an option patches it by id");
    const stacked = { id: "root", type: "stack", active: GEN, children: [block(GEN, "photocard"), block("z", "agents")] };
    assert.equal(skip(stacked).status, "skip", "a stack selects it by id");
  });
});

describe("folding", () => {
  test("folded is Herdr's sidebar rail width; anything under 160 px draws the rail", () => {
    assert.equal(RAIL_WIDTH, 44);
    assert.equal(isRail(44), true);
    assert.equal(isRail(159), true);
    assert.equal(isRail(160), false);
    assert.equal(isRail(300), false);
    assert.equal(isRail(0), false, "not measured yet: draw the full panel");
  });

  test("unfolding goes back to the last full width, kept within sensible limits", () => {
    assert.equal(unfoldWidth(340), 340);
    assert.equal(unfoldWidth(120), 200);
    assert.equal(unfoldWidth(2000), 640);
    for (const missing of [null, undefined, NaN, 0, "abc"]) assert.equal(unfoldWidth(missing), 300, String(missing));
  });
});
