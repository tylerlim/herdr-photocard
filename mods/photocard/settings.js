// The settings page (a dialog): slideshow, look, session goal and photos. Saves as you change it.

import { div, image } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { checking, closeOverlay, notify, props, watchFolder } from "herdr";
import { readHookState } from "./goals.js";
import { isInside } from "./logic.js";
import * as photos from "./photos.js";
import { button, cardSettings, foldPanel, hidePanel, icon, iconButton, saveSettings, withAlpha } from "./ui.js";

const INTERVALS = [["5", "5 s"], ["30", "30 s"], ["60", "1 min"], ["300", "5 min"], ["off", "Off"]];
const MOTIONS = [["slide", "Slide"], ["fade", "Fade"], ["none", "None"]];
const ORDERS = [["order", "In order"], ["shuffle", "Shuffle"]];
const FITS = [["fill", "Fill the card"], ["whole", "Whole photo"]];
const ON_OFF = [[true, "On"], [false, "Off"]];
const LABEL_WIDTH = 104;
const THUMB_W = 92;
const THUMB_H = 124;

export class SettingsPage {
  constructor(cx) {
    const s = cardSettings();
    this.title = InputState.new({ placeholder: "Text on the card (empty hides it)", value: s.title });
    this.subtitle = InputState.new({ placeholder: "Line under the card (empty hides it)", value: s.subtitle });
    this.title.on("change", () => saveSettings({ title: this.title.value() }));
    this.subtitle.on("change", () => saveSettings({ subtitle: this.subtitle.value() }));
    this.gallery = [];
    this.busy = false;
    this.closed = false;
    this.hooked = null; // null until read
    this.live = !checking();
    cx.spawn(async (cx) => (this.live ? this.watch(cx) : this.reload(cx)));
    cx.spawn(async (cx) => {
      this.hooked = await readHookState();
      cx.notify();
    });
  }

  close() {
    this.closed = true;
    this.watching?.cancel();
    this.title.release();
    this.subtitle.release();
  }

  async reload(cx) {
    this.gallery = await photos.listGallery();
    cx.notify();
  }

  /** Keeps the photo grid in step with both photo folders while the page is open. */
  async watch(cx) {
    await photos.ensureFolder().catch(() => {});
    try {
      let changed = null;
      for (;;) {
        const watching = watchFolder(photos.galleryDir());
        watching.catch(() => {}); // a refused watch is handled below, after the reload
        this.watching = watching;
        // The goal files live here too; only photo changes matter. The first pass catches
        // changes made while nothing was watching.
        if (!changed || changed.some((path) => !/[\\/]goals([\\/]|$)/.test(path))) await this.reload(cx);
        changed = await watching;
        if (this.closed || !changed.length) return; // closed, or the app reclaimed an idle watch
      }
    } catch {
      // Refused: the grid still refreshes after every add and remove made here.
    }
  }

  task(cx, work) {
    if (this.busy) return;
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await work();
      } catch (error) {
        notify({ title: "Photocard", body: String(error?.message ?? error), level: "error" });
      } finally {
        this.busy = false;
        await this.reload(cx);
      }
    });
  }

  pick(cx) {
    this.task(cx, () => photos.pickAndAdd());
  }

  drop(paths, cx) {
    this.task(cx, async () => photos.reportAdded(await photos.addPhotos(paths)));
  }

  remove(photo, cx) {
    if (photo.sample || photo.linked) return; // a folder's photo is removed in that folder
    this.task(cx, () => photos.removePhoto(photo.name));
  }

  chooseFolder(cx) {
    this.task(cx, async () => {
      const folder = await photos.pickSourceFolder();
      if (!folder) return;
      if (isInside(folder, photos.galleryDir())) {
        notify({ title: "Choose another folder", body: "That's Photocard's own folder. Choose the folder where you keep your photos.", level: "warning" });
        return;
      }
      saveSettings({ folder });
    });
  }

  openFolder() {
    photos.openFolder().catch((error) =>
      notify({ title: "Couldn't open the folder", body: String(error?.message ?? error), level: "error" }));
  }

  done() {
    closeOverlay(props().overlay);
  }

  hide() {
    hidePanel();
    this.done();
  }

  fold() {
    foldPanel();
    this.done();
  }

  // ------------------------------------------------------------ view

  render(t) {
    const s = cardSettings();
    return v_flex().id("pc-settings").size_full().min_h(0).bg(t.popover).rounded(8).text_size(13).text_color(t.foreground)
      .on_drop((event, cx) => this.drop(event.paths, cx))
      .child(this.top(t))
      .child(v_flex().id("pc-settings-body").flex_1().min_h(0).overflow_y_scrollbar().px(20).pb(18).gap(20)
        .child(this.section(t, "Slideshow", [
          this.row(t, "Change photo", this.choices(t, "pc-interval", s.interval, INTERVALS, (v) => saveSettings({ interval: v }))),
          this.row(t, "Animation", this.choices(t, "pc-motion", s.motion, MOTIONS, (v) => saveSettings({ motion: v }))),
          this.row(t, "Order", this.choices(t, "pc-order", s.order, ORDERS, (v) => saveSettings({ order: v }))),
        ]))
        .child(this.section(t, "Look", [
          this.row(t, "Photo fit", this.choices(t, "pc-fit", s.fit, FITS, (v) => saveSettings({ fit: v }))),
          this.row(t, "Glow", this.choices(t, "pc-glow", s.glow, ON_OFF, (v) => saveSettings({ glow: v }))),
          this.row(t, "Card text", this.input(t, "pc-title", this.title)),
          this.row(t, "Caption", this.input(t, "pc-subtitle", this.subtitle)),
          this.row(t, "Panel", v_flex().flex_1().min_w(0).gap(6)
            .child(h_flex().gap(8).items_center()
              .child(button(t, "pc-fold-panel", "Fold", "panel-right", () => this.fold()))
              .child(button(t, "pc-hide-panel", "Hide", "panel-hide", () => this.hide())))
            .child(div().text_size(11.5).text_color(t.dim)
              .child("Fold leaves a thin strip with a button to bring the panel back. Hide removes it until you run Photocard: show or hide panel (Ctrl+Shift+P)."))),
        ]))
        .child(this.goalSection(t, s))
        .child(this.photoSection(t, s)))
      .child(this.footer(t));
  }

  top(t) {
    return h_flex().flex_none().px(20).pt(18).pb(14).gap(8).items_center()
      .child(icon("sparkles", 16).text_color(t.accent))
      .child(div().flex_1().text_size(15).font_semibold().child("Photocard settings"))
      .child(div().text_size(11).text_color(t.dim).child("Esc"))
      .child(iconButton(t, "pc-close", "x", "Close", () => this.done()));
  }

  section(t, title, rows) {
    return v_flex().gap(10)
      .child(div().text_size(11).font_medium().text_color(t.dim).child(title.toUpperCase()))
      .children(rows);
  }

  row(t, label, control) {
    return h_flex().gap(12).items_center()
      .child(div().w(LABEL_WIDTH).flex_none().text_color(t.muted).child(label))
      .child(h_flex().flex_1().min_w(0).child(control));
  }

  choices(t, id, value, list, onPick) {
    return h_flex().gap(2).p(3).rounded(9).bg(t.raised).flex_wrap()
      .children(list.map(([choice, label]) => {
        const on = choice === value;
        return h_flex().id(`${id}-${String(choice)}`).h(26).px(10).items_center().rounded(7).text_size(12)
          .cursor_pointer().text_color(on ? t.solid_foreground : t.muted)
          .when(on, (el) => el.bg(t.solid))
          .when(!on, (el) => el.hover((st) => st.bg(t.hover).text_color(t.foreground)))
          .on_click(() => onPick(choice))
          .child(label);
      }));
  }

  input(t, id, state) {
    return div().id(id).flex_1().min_w(0).h(32).px(10).flex().items_center().rounded(8).border_1()
      .border_color(t.input).bg(t.background).cursor_text()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(Input.new(state).h_full().w_full().text_size(12.5).text_color(t.foreground));
  }

  goalSection(t, s) {
    const status = this.hooked === null ? "Checking…"
      : this.hooked ? "Connected: Claude Code's task lists show on the card."
      : "Not connected: the card shows live status only. To add task lists, run the installer again with -GoalHook (--goal-hook).";
    return this.section(t, "Session goal", [
      this.row(t, "Show", this.choices(t, "pc-goal", s.goal, ON_OFF, (v) => saveSettings({ goal: v }))),
      this.row(t, "Cheer points", this.choices(t, "pc-cheer", s.cheer, ON_OFF, (v) => saveSettings({ cheer: v }))),
      this.row(t, "Claude Code", h_flex().flex_1().min_w(0).gap(8).items_center()
        .child(div().size(7).flex_none().rounded_full().bg(this.hooked ? t.done : t.dim))
        .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.dim).child(status))),
    ]);
  }

  photoSection(t, s) {
    const own = this.gallery.filter((p) => !p.sample);
    const shown = own.length ? own : this.gallery;
    const hint = s.folder
      ? "Photos in your folder show here and follow it, so remove them there. Drop images to add more; × removes only those."
      : own.length
        ? "Drop images here or on the panel. Removing a photo deletes only the gallery's copy."
        : "Showing sample art. Add photos, drop images here, copy them into the folder, or choose a folder of your own.";
    return v_flex().gap(10)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().text_size(11).font_medium().text_color(t.dim).child(own.length ? `PHOTOS · ${own.length}` : "PHOTOS"))
        .child(button(t, "pc-open", "Open folder", "folder", () => this.openFolder()))
        .child(button(t, "pc-add", this.busy ? "Adding…" : "Add photos…", "plus", (_e, cx) => this.pick(cx), true)))
      .child(this.row(t, "Your folder", this.folderControl(t, s.folder)))
      .child(div().text_size(11.5).text_color(t.dim).child(hint))
      .child(h_flex().flex_wrap().gap(10).children(shown.map((p) => this.thumb(t, p))));
  }

  folderControl(t, folder) {
    return h_flex().flex_1().min_w(0).gap(8).items_center()
      .child(div().id("pc-folder-path").flex_1().min_w(0).text_size(12).text_color(folder ? t.foreground : t.dim).text_ellipsis_start()
        .tooltip(folder || "No folder chosen").child(folder || "None"))
      .child(button(t, "pc-folder", folder ? "Change…" : "Choose folder…", "folder", (_e, cx) => this.chooseFolder(cx)))
      .when(Boolean(folder), (el) => el.child(button(t, "pc-folder-unlink", "Unlink", "x", () => saveSettings({ folder: "" }))
        .tooltip("Stop showing this folder's photos. Nothing in the folder is deleted.")));
  }

  thumb(t, photo) {
    return div().id(`pc-thumb-${photo.path}`).relative().w(THUMB_W).h(THUMB_H).flex_none().rounded(8).overflow_hidden()
      .bg(t.background).border_1().border_color(t.border).tooltip(photo.linked ? `${photo.name} · from your folder` : photo.name)
      .child(image(photo.path).w(THUMB_W - 2).h(THUMB_H - 2))
      .when(!photo.sample && !photo.linked, (el) => el.child(h_flex().id(`pc-remove-${photo.path}`).absolute().top(4).right(4).size(22)
        .items_center().justify_center().rounded(11).bg(withAlpha(t.popover, "d9")).text_color(t.foreground)
        .cursor_pointer().hover((st) => st.bg(t.blocked).text_color(t.background)).tooltip("Remove from gallery")
        .on_click((_e, cx) => this.remove(photo, cx)).child(icon("x", 12))));
  }

  footer(t) {
    return h_flex().flex_none().px(20).py(12).gap(8).items_center().border_t(1).border_color(t.border)
      .child(div().flex_1().text_size(11.5).text_color(t.dim).child("Changes save automatically."))
      .child(button(t, "pc-done", "Done", null, () => this.done(), true));
  }
}
