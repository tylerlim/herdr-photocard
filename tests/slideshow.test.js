import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { Slideshow } from "../mods/photocard/slideshow.js";

const W = 100;
const at = (deck, motion = "slide") => Object.fromEntries(deck.layout(motion, W).map((p) => [p.i, p.left]));
const keys = (deck, motion = "slide") => Object.fromEntries(deck.layout(motion, W).map((p) => [p.i, p.key]));

describe("Slideshow with few photos", () => {
  test("no photos: nothing moves and nothing needs a size", () => {
    const deck = new Slideshow();
    deck.reset(0, 0, false);
    assert.equal(deck.step(1), false);
    assert.equal(deck.step(-1), false);
    assert.deepEqual(deck.visible(), []);
  });

  test("one photo: no neighbours, steps do nothing", () => {
    const deck = new Slideshow();
    deck.reset(1, 5, false);
    assert.equal(deck.index, 0);
    assert.equal(deck.step(1), false);
    assert.deepEqual(at(deck), { 0: 0 });
    assert.deepEqual(deck.visible(), [0]);
  });

  test("two photos forward: both slide left, then the one that left waits on the right", () => {
    const deck = new Slideshow();
    deck.reset(2, 0, false);
    assert.deepEqual(at(deck), { 0: 0, 1: W });
    const before = keys(deck);
    assert.equal(deck.step(1), true);
    assert.deepEqual(at(deck), { 1: 0, 0: -W });
    assert.deepEqual(keys(deck), before, "moving photos keep their ids so they animate");
    assert.equal(deck.settle(), true);
    assert.deepEqual(at(deck), { 1: 0, 0: W });
    assert.notEqual(keys(deck)[0], before[0], "the waiting photo jumps sides under a fresh id");
  });

  test("two photos back: the waiting photo still enters from the right (no crossing)", () => {
    const deck = new Slideshow();
    deck.reset(2, 0, false);
    deck.step(-1);
    assert.equal(deck.index, 1);
    assert.equal(deck.direction, 1);
    assert.deepEqual(at(deck), { 1: 0, 0: -W });
  });
});

describe("Slideshow movement", () => {
  test("three photos back: the previous photo enters from the left, the far one is re-keyed", () => {
    const deck = new Slideshow();
    deck.reset(3, 1, false);
    const before = keys(deck);
    deck.step(-1);
    assert.equal(deck.index, 0);
    assert.equal(deck.direction, -1);
    assert.deepEqual(at(deck), { 0: 0, 1: W, 2: -W });
    assert.equal(keys(deck)[0], before[0]);
    assert.equal(keys(deck)[1], before[1]);
    assert.notEqual(keys(deck)[2], before[2], "photo 2 moved from +W to -W, so it must not animate across");
  });

  test("shuffle where the waiting photo is also the previous one moves forward", () => {
    const deck = new Slideshow(() => 0); // index 1 of 3: others [0, 2], picks 0 = previous
    deck.reset(3, 1, true);
    assert.equal(deck.upcoming, 0);
    deck.step(-1);
    assert.equal(deck.index, 0);
    assert.equal(deck.direction, 1);
    // 1 leaves left while 0 arrives from the right; 2 is the new "previous", parked off-card.
    assert.deepEqual(at(deck), { 0: 0, 1: -W, 2: -W });
  });

  test("rapid next before settling keeps the arriving photo's id", () => {
    const deck = new Slideshow();
    deck.reset(4, 0, false);
    deck.step(1);
    const waiting = keys(deck)[2];
    deck.step(1);
    assert.equal(deck.index, 2);
    assert.equal(deck.outgoing, 1);
    assert.equal(keys(deck)[2], waiting);
    assert.deepEqual(at(deck), { 2: 0, 1: -W, 3: W });
  });

  test("show() ignores the current photo and out-of-range targets", () => {
    const deck = new Slideshow();
    deck.reset(3, 0, false);
    assert.equal(deck.show(0, 1), false);
    assert.equal(deck.show(3, 1), false);
    assert.equal(deck.show(-1, 1), false);
    assert.equal(deck.show(2, -1), true);
    assert.equal(deck.index, 2);
  });

  test("settle() with nothing moving does nothing", () => {
    const deck = new Slideshow();
    deck.reset(3, 0, false);
    assert.equal(deck.settle(), false);
  });

  test("fade draws the outgoing photo above the new one until it settles", () => {
    const deck = new Slideshow();
    deck.reset(3, 0, false);
    deck.step(1);
    assert.deepEqual(deck.layout("fade", W).map((p) => [p.i, p.opacity]), [[1, 1], [0, 0]]);
    deck.settle();
    assert.deepEqual(deck.layout("fade", W).map((p) => [p.i, p.opacity]), [[1, 1]]);
  });
});

describe("Slideshow resets and settings", () => {
  test("reset mid-animation stops the move and renews every id", () => {
    const deck = new Slideshow();
    deck.reset(3, 0, false);
    const before = keys(deck);
    deck.step(1);
    deck.reset(4, 1, false);
    assert.equal(deck.outgoing, null);
    const after = keys(deck);
    for (const i of Object.keys(after)) assert.notEqual(after[i], before[i]);
  });

  test("reset clamps the starting photo", () => {
    const deck = new Slideshow();
    deck.reset(3, 9, false);
    assert.equal(deck.index, 2);
    deck.reset(3, -4, false);
    assert.equal(deck.index, 0);
  });

  test("turning shuffle off re-picks the waiting photo under fresh ids", () => {
    const deck = new Slideshow(() => 0.99); // index 0 of 4: others [1, 2, 3], picks 3
    deck.reset(4, 0, true);
    assert.equal(deck.upcoming, 3);
    const before = keys(deck);
    assert.equal(deck.setShuffle(false), true);
    assert.equal(deck.upcoming, 1);
    assert.notEqual(keys(deck)[1], before[1]);
    assert.equal(deck.setShuffle(false), false, "no change, nothing to do");
  });

  test("visible() lists the photos on and beside the card", () => {
    const deck = new Slideshow();
    deck.reset(5, 2, false);
    assert.deepEqual(deck.visible().sort(), [1, 2, 3]);
  });
});
