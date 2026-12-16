// The slideshow's state, with no Herdr imports: which photo shows, which one waits beside
// it, and the element ids that let the native slide animate only the photos that move.

import { pickUpcoming, placements, prevIndex } from "./logic.js";

export class Slideshow {
  constructor(random = Math.random) {
    this.random = random;
    this.count = 0;
    this.index = 0;
    this.upcoming = null;
    this.outgoing = null;
    this.direction = 1;
    this.shuffle = false;
    this.epoch = 0;
    this.generation = new Map();
  }

  /** A new photo list: start at `index` (clamped), every id fresh, nothing moving. */
  reset(count, index, shuffle) {
    this.count = count;
    this.index = count ? Math.min(Math.max(0, index), count - 1) : 0;
    this.outgoing = null;
    this.direction = 1;
    this.shuffle = shuffle;
    this.epoch++;
    this.generation.clear();
    this.upcoming = pickUpcoming(this.index, count, shuffle, this.random);
  }

  /** Re-picks the waiting photo when the order changes. True when something changed. */
  setShuffle(shuffle) {
    if (shuffle === this.shuffle) return false;
    this.shuffle = shuffle;
    const next = pickUpcoming(this.index, this.count, shuffle, this.random);
    // Both swap places without animating: the old one leaves the right, the new one arrives there.
    if (this.upcoming !== null) this.bump(this.upcoming);
    if (next !== null) this.bump(next);
    this.upcoming = next;
    return true;
  }

  /** One photo forward or back. False when there is nowhere to go. */
  step(direction) {
    if (this.count < 2) return false;
    const target = direction > 0 ? (this.upcoming ?? (this.index + 1) % this.count) : prevIndex(this.index, this.count);
    return this.show(target, direction);
  }

  /** Shows photo `target`. False when it is already shown or out of range. */
  show(target, direction) {
    if (!Number.isInteger(target) || target < 0 || target >= this.count || target === this.index) return false;
    // The waiting photo is parked on the right, so it always enters from the right.
    const from = target === this.upcoming ? 1 : direction;
    // Photos that neither leave nor arrive get fresh ids, so none slides across the card.
    for (let i = 0; i < this.count; i++) if (i !== target && i !== this.index) this.bump(i);
    this.outgoing = this.index;
    this.direction = from;
    this.index = target;
    this.upcoming = pickUpcoming(target, this.count, this.shuffle, this.random);
    return true;
  }

  /** After a move: the photo that left gets a fresh id, so it can wait on either side. */
  settle() {
    if (this.outgoing === null) return false;
    this.bump(this.outgoing);
    this.outgoing = null;
    return true;
  }

  /** What to draw: [{ i, key, left, opacity }], current photo first. */
  layout(motion, width) {
    return placements({
      index: this.index, outgoing: this.outgoing, direction: this.direction,
      upcoming: this.upcoming, previous: prevIndex(this.index, this.count), motion, width,
    }).map((p) => ({ ...p, key: this.keyOf(p.i) }));
  }

  /** Photos on or beside the card: the ones whose pixel size matters now. */
  visible() {
    if (!this.count) return [];
    return [...new Set([this.index, this.upcoming, prevIndex(this.index, this.count)])].filter((i) => i !== null);
  }

  keyOf(i) {
    return `pc-${this.epoch}-${i}-${this.generation.get(i) ?? 0}`;
  }

  bump(i) {
    this.generation.set(i, (this.generation.get(i) ?? 0) + 1);
  }
}
