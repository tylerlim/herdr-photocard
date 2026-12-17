// The panel: a framed photocard that changes photo on a timer, a caption, and the Session goal card.

import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, focused, nextCommand, notify, panes, settings as appSettings, watchFolder, window } from "herdr";
import { goalCard } from "./goalcard.js";
import * as goals from "./goals.js";
import { cardSize, changedPhotoNames, coverBox, intervalLabel, intervalMs, isRail, touchedPaths } from "./logic.js";
import * as photos from "./photos.js";
import {
  agentKind, elapsedLabel, goalCardHeight, listLayout, pickAgent, pickGoal, sessionTitle, summarize, visibleSubagents, visibleTasks,
} from "./session.js";
import { Slideshow } from "./slideshow.js";
import {
  button, cardSettings, claimBlockId, foldPanel, framePaint, hidePanel, icon, iconButton, openSettings, rememberWidth,
  saveSettings, unfoldPanel, withAlpha,
} from "./ui.js";

const HEADER = 46;
const PAD = 14;
const FRAME = 8;
const RADIUS = 16;
const CAPTION = 56;
const CARD_RATIO = 1.42;
const MOTION_MS = { slide: 520, fade: 700, none: 0 };
const SETTLE_MS = 90;
const RETRY_SECONDS = 60; // restart a folder watch the app reclaimed or refused
const CLAIM_SECONDS = 30;  // how long to look for a newly docked block to name
const CURRENT_KEY = "photocard.current";
const GOAL_GAP = 10;          // between the caption and the goal card
const GOAL_MIN_PANEL = 560;   // shorter panels keep the room for the photo
const GOAL_REFRESH = 30;      // seconds between "12m" label refreshes
const GOAL_RETRY = 5;         // seconds between attempts to (re)start the goal watch
const GOAL_ROWS_BY_HEIGHT = [[820, 4], [700, 3], [0, 2]]; // panel height -> task rows shown
const SUBAGENT_ROWS_BY_HEIGHT = [[820, 2], [0, 1]]; // panel height -> sub-agent rows shown
const OPEN_EXTRA_ROWS = 4;    // an opened task list shows this many more rows, then scrolls
const SUBAGENT_OPEN_ROWS = 4; // an opened sub-agent list shows up to this many, then scrolls

export class Panel {
  constructor(cx) {
    this.gallery = [];        // [{ name, path, sample }]
    this.sizes = new Map();   // path -> { width, height }, null while reading, false if unreadable
    this.deck = new Slideshow();
    this.paused = false;
    this.changedAt = Date.now();
    this.seconds = 0;
    this.width = 0;
    this.height = 0;
    this.closed = false;
    this.watching = null;
    this.goals = [];          // goal files from the Claude Code hook
    this.hooked = false;      // whether that hook is in Claude Code's settings
    this.goalWatching = null;
    this.goalLoop = false;    // true from the moment a goal watch starts until it ends
    this.goalRetryAt = 0;
    this.folder = null;       // the chosen folder the copies follow; null until the first sync
    this.folderWatching = null;
    this.folderLoop = false;  // true from the moment a folder sync starts until its watch ends
    this.folderRetryAt = 0;
    this.folderWarned = "";   // the folder last reported unreadable, so it's said once
    this.folderFailed = new Set(); // copy failures already reported
    this.goalFold = { tasks: false, subagents: false }; // sections folded away from their heading
    this.goalOpen = { tasks: false, subagents: false }; // lists opened with "+N more"
    this.live = !checking();
    if (!this.live) {
      cx.spawn(async (cx) => this.reload(cx));
      return;
    }
    this.watch(cx);
    this.watchGoals(cx);
    this.checkHook(cx);
    this.claimed = false;
    cx.timer.every(1000, (cx) => this.tick(cx));
    cx.spawn(async (cx) => this.listen(cx));
  }

  close() {
    this.closed = true;
    this.watching?.cancel();
    this.goalWatching?.cancel();
    this.folderWatching?.cancel();
    this.settle?.cancel();
  }

  // ------------------------------------------------------------ data

  async reload(cx, stale = []) {
    if (this.live) await photos.ensureFolder().catch(() => {});
    const gallery = await photos.listGallery();
    if (gallery.map((p) => p.path).join("\n") !== this.gallery.map((p) => p.path).join("\n")) {
      const current = this.gallery[this.deck.index]?.path ?? localStorage.getItem(CURRENT_KEY);
      this.gallery = gallery;
      this.deck.reset(gallery.length, gallery.findIndex((p) => p.path === current), shuffled());
      this.changedAt = Date.now(); // a new list starts a full interval, not one already used up
    }
    this.loadSizes(cx, stale);
    cx.notify();
  }

  /** Watches the photos folder until the panel closes. tick() restarts a watch that ended. */
  watch(cx) {
    if (this.closed || this.watching) return;
    const dir = photos.photoDir();
    cx.spawn(async (cx) => {
      let stale = [];
      try {
        for (;;) {
          const watching = watchFolder(dir);
          watching.catch(() => {}); // a refused watch is handled below, after the reload
          this.watching = watching;
          await this.reload(cx, stale); // catches changes made while nothing was watching
          const changed = await watching;
          if (this.closed || !changed.length) return; // closed, or the app reclaimed an idle watch
          stale = touchedPaths(changed, [...this.sizes.keys()], dir);
        }
      } catch {
        // Refused (too many folders): tick() tries again.
      } finally {
        this.watching = null;
      }
    });
  }

  /** Watches the goal files while the goal card is on. tick() starts it again when it ends. */
  watchGoals(cx) {
    if (this.closed || this.goalLoop || !cardSettings().goal) return;
    this.goalLoop = true; // set before the first await, so two ticks can't start two loops
    cx.spawn(async (cx) => {
      try {
        await goals.ensureGoalDir();
        let changed = null;
        for (;;) {
          const watching = watchFolder(goals.goalDir());
          watching.catch(() => {}); // a refused watch is handled below, after the read
          this.goalWatching = watching;
          // The hook's lock and temp files change too; only goal files matter.
          if (!changed || changed.some((path) => !/\.(lock|tmp|stale)$/i.test(path))) await this.readGoals(cx);
          changed = await watching;
          if (this.closed || !changed.length || !cardSettings().goal) return;
        }
      } catch {
        // Refused or unreadable: tick() tries again.
      } finally {
        this.goalWatching = null;
        this.goalLoop = false;
      }
    });
  }

  /**
   * Keeps the copies of the folder chosen in settings in step: syncs, then waits for the folder
   * to change. tick() starts it again for a new folder, or when the watch ends or is refused
   * (every RETRY_SECONDS, which then works as a poll).
   */
  followFolder(cx) {
    if (this.closed || this.folderLoop) return;
    this.folderLoop = true; // set before the first await, so two ticks can't start two loops
    const folder = cardSettings().folder;
    this.folder = folder;
    cx.spawn(async (cx) => {
      try {
        let changed = [];
        for (;;) {
          const watching = folder ? watchFolder(folder) : null;
          watching?.catch(() => {}); // a refused watch is handled below, after the sync
          this.folderWatching = watching;
          await this.syncFolder(cx, folder, changed); // catches changes made while nothing was watching
          if (!watching) return; // no folder: its copies are gone and there's nothing to watch
          const paths = await watching;
          if (this.closed || !paths.length || cardSettings().folder !== folder) return;
          changed = changedPhotoNames(paths, folder);
        }
      } catch {
        // Refused or unreadable: tick() syncs and tries again.
      } finally {
        this.folderWatching = null;
        this.folderLoop = false;
      }
    });
  }

  async syncFolder(cx, folder, changed) {
    const result = await photos.syncFolder(folder, changed);
    if (result.unreadable && this.folderWarned !== folder) {
      notify({
        title: "Couldn't read your photo folder",
        body: `${folder}\n${result.unreadable}\nIts photos stay on the panel until it can be read again.`,
        level: "warning",
      });
    }
    this.folderWarned = result.unreadable ? folder : "";
    const fresh = result.failed.filter((f) => !this.folderFailed.has(f));
    for (const f of fresh) this.folderFailed.add(f);
    if (fresh.length) notify({ title: "Some photos weren't copied from your folder", body: fresh.join("\n"), level: "error" });
    if (result.copied.length || result.removed.length) {
      await this.reload(cx, result.copied.map((name) => `${photos.FOLDER_COPIES}/${name}`));
    }
  }

  async readGoals(cx) {
    const next = await goals.loadGoals();
    if (JSON.stringify(next) === JSON.stringify(this.goals)) return; // nothing to redraw
    this.goals = next;
    cx.notify();
  }

  checkHook(cx) {
    cx.spawn(async (cx) => {
      const hooked = await goals.readHookState();
      if (hooked !== this.hooked) {
        this.hooked = hooked;
        cx.notify();
      }
    });
  }

  async listen(cx) {
    for (;;) {
      const command = await nextCommand();
      if (command === "next") this.step(1, cx);
      else if (command === "prev") this.step(-1, cx);
      else if (command === "toggle") this.togglePause(cx);
      else if (command === "settings") openSettings();
      else if (command === "hide") hidePanel();
      else if (command === "fold") (isRail(this.width) ? unfoldPanel() : foldPanel());
      else if (command === "goal") this.toggleGoal(cx);
    }
  }

  /** Reads the pixel size of photos on or beside the card. `stale` ones are read again. */
  loadSizes(cx, stale = []) {
    const again = new Set(stale);
    const wanted = this.deck.visible().map((i) => this.gallery[i])
      .filter((p) => p && (again.has(p.path) || !this.sizes.has(p.path)));
    // Changed photos that aren't near the card are read when they come up.
    for (const path of again) if (!wanted.some((p) => p.path === path)) this.sizes.delete(path);
    if (!wanted.length) return;
    // A known size stays while it's re-read, so a folder change doesn't flash the photo.
    for (const p of wanted) if (!this.sizes.get(p.path)) this.sizes.set(p.path, null);
    cx.spawn(async (cx) => {
      for (const p of wanted) this.sizes.set(p.path, (await photos.readSize(p.path)) ?? false);
      cx.notify();
    });
  }

  // ------------------------------------------------------------ slideshow

  tick(cx) {
    this.seconds++;
    // The first ticks, not init: a block docked a moment ago may not be in layout() yet.
    if (!this.claimed && this.seconds <= CLAIM_SECONDS) this.claimed = claimBlockId();
    if (this.seconds % RETRY_SECONDS === 0) {
      this.watch(cx);
      this.checkHook(cx);
    }
    // Turned on in settings, or the last watch ended: start one soon, without hammering a refusal.
    if (!this.goalLoop && this.seconds >= this.goalRetryAt && cardSettings().goal) {
      this.goalRetryAt = this.seconds + GOAL_RETRY;
      this.watchGoals(cx);
    }
    // A new folder in settings: stop watching the old one (its loop then ends), then follow it.
    const folder = cardSettings().folder;
    if (this.folderLoop && folder !== this.folder) this.folderWatching?.cancel();
    if (!this.folderLoop && (folder !== this.folder || (folder && this.seconds >= this.folderRetryAt))) {
      this.folderRetryAt = this.seconds + RETRY_SECONDS;
      this.followFolder(cx);
    }
    if (this.seconds % GOAL_REFRESH === 0 && cardSettings().goal) cx.notify();
    // Remember the full width (at most once a second, not on every step of a drag) for unfolding.
    const full = Math.round(this.width);
    if (!isRail(full) && full > 0 && full !== this.savedWidth) {
      this.savedWidth = full;
      rememberWidth(full);
    }
    if (this.deck.setShuffle(shuffled())) {
      this.loadSizes(cx);
      cx.notify();
    }
    if (this.paused || this.gallery.length < 2) return;
    if (window()?.visible === false) {
      this.changedAt = Date.now();
      return;
    }
    const ms = intervalMs(cardSettings().interval);
    if (ms !== null && Date.now() - this.changedAt >= ms) this.step(1, cx);
  }

  step(direction, cx) {
    this.deck.setShuffle(shuffled());
    if (this.deck.step(direction)) this.moved(cx);
  }

  show(target, cx) {
    if (this.deck.show(target, 1)) this.moved(cx);
  }

  /** The deck moved: remember the photo, read sizes, and re-id the leaver once it's off the card. */
  moved(cx) {
    this.changedAt = Date.now();
    if (this.live) localStorage.setItem(CURRENT_KEY, this.gallery[this.deck.index].path);
    this.loadSizes(cx);
    this.settle?.cancel();
    this.settle = cx.timer.after((MOTION_MS[cardSettings().motion] ?? 0) + SETTLE_MS, (cx) => this.settled(cx));
    cx.notify();
  }

  settled(cx) {
    this.settle = null;
    if (this.deck.settle()) cx.notify();
  }

  toggleGoal(cx) {
    const goal = !cardSettings().goal;
    saveSettings({ goal });
    this.watchGoals(cx); // a no-op when off or already watching
  }

  /** Folds or unfolds ("goalFold"), or opens or shuts ("goalOpen"), one of the goal card's lists. */
  toggleGoalList(state, which, cx) {
    this[state] = { ...this[state], [which]: !this[state][which] };
    cx.notify();
  }

  togglePause(cx) {
    this.paused = !this.paused;
    this.changedAt = Date.now();
    cx.notify();
  }

  // ------------------------------------------------------------ input

  resize(size, cx) {
    // Sizes arrive in window pixels; lengths we write are scaled by the zoom.
    const zoom = Number(appSettings().zoom) || 1;
    const width = size.width / zoom, height = size.height / zoom;
    if (Math.abs(width - this.width) < 0.5 && Math.abs(height - this.height) < 0.5) return;
    this.width = width;
    this.height = height;
    cx.notify();
  }

  drop(paths, cx) {
    cx.spawn(async (cx) => {
      try {
        const result = await photos.addPhotos(paths);
        photos.reportAdded(result);
        await this.reload(cx);
        const first = this.gallery.findIndex((p) => !p.sample && p.name === result.added[0]);
        if (first >= 0) this.show(first, cx);
      } catch (error) {
        notify({ title: "Couldn't add photos", body: String(error?.message ?? error), level: "error" });
      }
    });
  }

  pick(cx) {
    cx.spawn(async (cx) => {
      try {
        if (await photos.pickAndAdd()) await this.reload(cx);
      } catch (error) {
        notify({ title: "Couldn't add photos", body: String(error?.message ?? error), level: "error" });
      }
    });
  }

  // ------------------------------------------------------------ view

  render(t) {
    if (isRail(this.width)) return this.rail(t);
    const s = cardSettings();
    return v_flex().id("photocard").size_full().min_h(0).bg(t.chrome).text_color(t.foreground)
      .on_size_change((size, cx) => this.resize(size, cx))
      .on_drop((event, cx) => this.drop(event.paths, cx))
      .child(this.header(t, s))
      .child(this.gallery.length ? this.body(t, s) : this.empty(t));
  }

  header(t, s) {
    const many = this.gallery.length > 1;
    const auto = intervalMs(s.interval) !== null;
    return h_flex().h(HEADER).flex_none().pl(14).pr(8).gap(2).items_center()
      .child(h_flex().flex_1().min_w(0).gap(7).items_center().text_size(12.5).font_medium().text_color(t.muted)
        .child(icon("sparkles", 14).text_color(t.accent))
        .child(div().truncate().child("Photocard")))
      .when(many, (el) => el.child(iconButton(t, "pc-prev", "chevron-left", "Previous photo", (_e, cx) => this.step(-1, cx))))
      .when(many && auto, (el) => el.child(iconButton(t, "pc-play", this.paused ? "play" : "pause",
        this.paused ? "Resume slideshow" : "Pause slideshow", (_e, cx) => this.togglePause(cx))))
      .when(many, (el) => el.child(iconButton(t, "pc-next", "chevron-right", "Next photo", (_e, cx) => this.step(1, cx))))
      .child(iconButton(t, "pc-settings", "settings", "Photocard settings", () => openSettings()))
      .child(iconButton(t, "pc-fold", "panel-right", "Fold panel", () => foldPanel()));
  }

  /** Folded (or dragged narrow): a strip with the button that brings the panel back, like Herdr's sidebar. */
  rail(t) {
    return v_flex().id("photocard").size_full().min_h(0).items_center().bg(t.chrome).text_color(t.foreground)
      .on_size_change((size, cx) => this.resize(size, cx))
      .child(h_flex().h(HEADER).flex_none().items_center().justify_center()
        .child(iconButton(t, "pc-unfold", "panel-right", "Show Photocard", () => unfoldPanel())))
      .child(icon("sparkles", 14).text_color(t.accent));
  }

  body(t, s) {
    const goal = s.goal && this.height >= GOAL_MIN_PANEL ? this.goalModel(s) : null;
    const goalHeight = goal ? goalCardHeight(goal.size) : 0;
    const below = CAPTION + (goal ? GOAL_GAP + goalHeight : 0);
    const card = cardSize(this.width, this.height, { header: HEADER, pad: PAD, caption: below, ratio: CARD_RATIO });
    return v_flex().flex_1().min_h(0).px(PAD).pb(PAD).gap(GOAL_GAP).items_center()
      .when(card.width > 0, (el) => el.child(this.card(t, s, card.width, card.height)))
      .child(this.caption(t, s))
      .when(Boolean(goal), (el) => el.child(goalCard(t, goal, Math.max(0, this.width - PAD * 2), goalHeight)));
  }

  /** What the goal card shows: the agent you're looking at and its goal file, if any. */
  goalModel(s) {
    const agent = pickAgent(agents(), focused());
    if (!agent) return { agent: null, size: { agent: false } };
    const cwd = panes().find((p) => p.pane === agent.pane)?.cwd ?? null;
    const now = Date.now();
    const windows = photos.onWindows();
    const goal = pickGoal(this.goals, { cwd, kind: agentKind(agent) }, now, windows);
    const tasks = goal?.tasks ?? [];
    const summary = summarize(tasks);
    const rows = GOAL_ROWS_BY_HEIGHT.find(([min]) => this.height >= min)[1];
    const view = listLayout({
      all: tasks, shut: visibleTasks(tasks, rows), open: this.goalOpen.tasks,
      folded: this.goalFold.tasks && summary.total > 0, openMax: rows + OPEN_EXTRA_ROWS,
    });
    const helperRows = SUBAGENT_ROWS_BY_HEIGHT.find(([min]) => this.height >= min)[1];
    const helpers = goal?.subagents ?? [];
    const shutHelpers = visibleSubagents(helpers, now, helperRows);
    const subagents = listLayout({
      all: visibleSubagents(helpers, now, Infinity).rows, shut: shutHelpers, open: this.goalOpen.subagents,
      folded: this.goalFold.subagents && shutHelpers.rows.length > 0, openMax: SUBAGENT_OPEN_ROWS,
    });
    const cheer = s.cheer && summary.total > 0;
    return {
      agent, title: sessionTitle(agent), status: agent.status, elapsed: elapsedLabel(agent.since, now),
      summary, view, subagents, cheer, hooked: this.hooked, windows,
      onFold: (which) => (_e, cx) => this.toggleGoalList("goalFold", which, cx),
      onOpen: (which) => (_e, cx) => this.toggleGoalList("goalOpen", which, cx),
      size: {
        agent: true, tasks: view.slots, more: view.toggle, cheer, tasksFolded: view.folded,
        subagents: subagents.slots, subagentsMore: subagents.toggle, subagentsFolded: subagents.folded,
      },
    };
  }

  card(t, s, w, h) {
    const pw = w - FRAME * 2, ph = h - FRAME * 2;
    const items = this.deck.layout(s.motion, pw);
    return div().id("pc-card").relative().w(w).h(h).flex_none().rounded(RADIUS).shadow_lg()
      .when(this.gallery.length > 1, (el) => el.cursor_pointer().on_click((_e, cx) => this.step(1, cx)))
      .child(framePaint(t, w, h, RADIUS))
      .child(div().id("pc-photo").absolute().left(FRAME).top(FRAME).w(pw).h(ph).overflow_hidden().rounded(10).bg(t.background)
        .children(items.map((item) => this.slide(item, s, pw, ph)))
        .when(Boolean(s.title), (el) => el.child(this.ribbon(t, s.title))))
      .when(s.glow, (el) => el.child(div().absolute().top(0).left(0).size_full().rounded(RADIUS).border_2()
        .border_color(t.accent).loop("opacity", { from: 0.25, to: 0.95, period: 2600 })));
  }

  slide({ i, key, left, opacity }, s, w, h) {
    const el = div().id(key).absolute().top(0).left(left).w(w).h(h).overflow_hidden().opacity(opacity)
      .child(this.picture(this.gallery[i], s.fit, w, h));
    if (s.motion === "slide") return el.transition("left", { duration: MOTION_MS.slide, easing: "ease-in-out" });
    if (s.motion === "fade") return el.transition("opacity", { duration: MOTION_MS.fade, easing: "ease-in-out" });
    return el;
  }

  picture(photo, fit, w, h) {
    // Images need pixel sizes: a percentage size (size_full) lays out at zero.
    const size = this.sizes.get(photo.path);
    if (fit !== "fill" || !size) return image(photo.path).w(w).h(h);
    const box = coverBox(size, { width: w, height: h });
    return image(photo.path).absolute().left(box.left).top(box.top).w(box.width).h(box.height);
  }

  ribbon(t, title) {
    return h_flex().absolute().left(0).right(0).bottom(14).justify_center()
      .child(div().px(14).py(4).rounded(10).bg(withAlpha(t.background, "c0")).border_1()
        .border_color(withAlpha(t.accent, "80")).text_size(19).font_bold().text_color(t.accent).child(title));
  }

  caption(t, s) {
    const count = this.gallery.length;
    const status = count < 2 ? "" : this.paused ? " · paused" : ` · ${intervalLabel(s.interval)}`;
    const sample = this.gallery[this.deck.index]?.sample;
    const detail = sample ? `Sample art · drop your photos here${status}` : `${this.deck.index + 1} of ${count}${status}`;
    return v_flex().flex_none().items_center().gap(2)
      .when(Boolean(s.subtitle), (el) => el.child(div().text_size(14).font_semibold().text_color(t.foreground).child(s.subtitle)))
      .child(div().text_size(11.5).text_color(t.dim).child(detail));
  }

  empty(t) {
    return v_flex().flex_1().min_h(0).p(PAD).child(
      v_flex().id("pc-empty").flex_1().items_center().justify_center().gap(10).p(16).rounded(14)
        .border_1().border_color(t.border).text_size(12.5).text_color(t.muted)
        .child(icon("image", 28).text_color(t.accent))
        .child(div().text_center().child("Drop photos here"))
        .child(button(t, "pc-empty-add", "Add photos…", "plus", (_e, cx) => this.pick(cx), true)));
  }
}

function shuffled() {
  return cardSettings().order === "shuffle";
}
