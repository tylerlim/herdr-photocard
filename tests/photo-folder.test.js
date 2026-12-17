import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { changedPhotoNames, cleanFolder, isInside, joinPath, normalizeSettings, planFolderSync, DEFAULT_SETTINGS } from "../mods/photocard/logic.js";

describe("isInside", () => {
  const own = "C:\\Users\\me/.config/herdr-app/photocard";
  test("is true for the folder itself and anything under it, whatever the separators or case", () => {
    assert.equal(isInside("C:/Users/me/.config/herdr-app/photocard", own), true);
    assert.equal(isInside("c:\\users\\me\\.config\\herdr-app\\photocard\\folder\\", own), true);
  });

  test("is false for folders beside it or above it", () => {
    assert.equal(isInside("C:/Users/me/.config/herdr-app/photocard-old", own), false);
    assert.equal(isInside("C:/Users/me/.config/herdr-app", own), false);
    assert.equal(isInside("D:/Photos", own), false);
  });
});

describe("joinPath", () => {
  test("adds one separator, none after a drive or root", () => {
    assert.equal(joinPath("/Users/me/Pictures", "a.jpg"), "/Users/me/Pictures/a.jpg");
    assert.equal(joinPath("D:\\Photos", "a.jpg"), "D:\\Photos/a.jpg");
    assert.equal(joinPath("D:\\", "a.jpg"), "D:\\a.jpg");
    assert.equal(joinPath("/", "a.jpg"), "/a.jpg");
  });
});

describe("cleanFolder", () => {
  test("keeps absolute paths on every system, trimmed", () => {
    assert.equal(cleanFolder("  /Users/me/Pictures/IU  "), "/Users/me/Pictures/IU");
    assert.equal(cleanFolder("C:\\Users\\me\\Pictures"), "C:\\Users\\me\\Pictures");
    assert.equal(cleanFolder("D:/Photos"), "D:/Photos");
    assert.equal(cleanFolder("\\\\nas\\photos"), "\\\\nas\\photos");
  });

  test("drops trailing separators but keeps a drive or root on its own", () => {
    assert.equal(cleanFolder("/Users/me/Pictures/"), "/Users/me/Pictures");
    assert.equal(cleanFolder("D:\\Photos\\\\"), "D:\\Photos");
    assert.equal(cleanFolder("D:\\"), "D:\\");
    assert.equal(cleanFolder("/"), "/");
  });

  test("refuses anything that isn't an absolute path", () => {
    for (const value of ["", "   ", "Pictures", "./photos", "~/Pictures", "C:photos", 42, null, undefined, {}, ["/a"]]) {
      assert.equal(cleanFolder(value), "", String(value));
    }
    assert.equal(cleanFolder(`/${"a".repeat(2000)}`), "");
    assert.equal(cleanFolder("/photos\nrm -rf"), "");
  });
});

describe("normalizeSettings folder", () => {
  test("defaults to no folder", () => {
    assert.equal(DEFAULT_SETTINGS.folder, "");
    assert.equal(normalizeSettings({}).folder, "");
  });

  test("keeps a valid folder and drops an invalid one", () => {
    assert.equal(normalizeSettings({ folder: "/Users/me/Pictures/" }).folder, "/Users/me/Pictures");
    assert.equal(normalizeSettings({ folder: "Pictures" }).folder, "");
  });
});

describe("planFolderSync", () => {
  test("copies new photos and removes copies the folder no longer has", () => {
    assert.deepEqual(planFolderSync(["a.jpg", "b.png", "c.webp"], ["b.png", "old.jpg"]), {
      copy: ["a.jpg", "c.webp"],
      remove: ["old.jpg"],
    });
  });

  test("copies a changed photo again, but only while the folder still has it", () => {
    assert.deepEqual(planFolderSync(["a.jpg", "b.png"], ["a.jpg", "b.png"], ["b.png", "gone.jpg"]), {
      copy: ["b.png"],
      remove: [],
    });
  });

  test("ignores files that aren't photos, on both sides", () => {
    assert.deepEqual(planFolderSync(["a.jpg", "notes.txt", ".DS_Store"], ["a.jpg", "desktop.ini"], ["notes.txt"]), {
      copy: [],
      remove: [],
    });
  });

  test("an empty folder (or none chosen) removes every copy", () => {
    assert.deepEqual(planFolderSync([], ["a.jpg", "b.png"]), { copy: [], remove: ["a.jpg", "b.png"] });
  });

  test("a folder that can't be read keeps every copy", () => {
    assert.deepEqual(planFolderSync(null, ["a.jpg", "b.png"], ["a.jpg"]), { copy: [], remove: [] });
  });

  test("lists each photo once, in natural order", () => {
    assert.deepEqual(planFolderSync(["b10.jpg", "b2.jpg", "b2.jpg"], [], ["b2.jpg"]), {
      copy: ["b2.jpg", "b10.jpg"],
      remove: [],
    });
  });
});

describe("changedPhotoNames", () => {
  test("names the photos directly in the folder that a watch reported", () => {
    const changed = ["C:\\Pics\\IU\\a.jpg", "C:/Pics/IU/b.PNG", "C:\\Pics\\IU\\notes.txt"];
    assert.deepEqual(changedPhotoNames(changed, "C:\\Pics\\IU"), ["a.jpg", "b.PNG"]);
  });

  test("matches the folder whatever its case or trailing separator", () => {
    assert.deepEqual(changedPhotoNames(["c:/pics/iu/a.jpg"], "C:\\Pics\\IU\\"), ["a.jpg"]);
  });

  test("skips photos in subfolders and in other folders", () => {
    const changed = ["/home/me/Pictures/trip/a.jpg", "/home/me/Pictures-old/b.jpg", "/home/me/Pictures/c.jpg"];
    assert.deepEqual(changedPhotoNames(changed, "/home/me/Pictures"), ["c.jpg"]);
  });

  test("the folder itself (refresh everything) names no single photo", () => {
    assert.deepEqual(changedPhotoNames(["/home/me/Pictures"], "/home/me/Pictures"), []);
  });
});
