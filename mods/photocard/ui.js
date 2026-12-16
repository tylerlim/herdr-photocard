// Shared by the panel and the settings page: the settings store, icons, buttons, the frame.

import { svg, Background, PathBuilder } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, notify, openOverlay, run, setShared, shared } from "herdr";
import { RAIL_WIDTH, normalizeSettings, planBlockId, unfoldWidth } from "./logic.js";

/** Every setting, in shared state: it persists and both views re-render when it changes. */
const SETTINGS_KEY = "photocard.settings";

export function cardSettings() {
  return normalizeSettings(shared(SETTINGS_KEY));
}

export function saveSettings(patch) {
  setShared(SETTINGS_KEY, normalizeSettings({ ...cardSettings(), ...patch }));
}

/** The panel's block id in the layout, so the palette and keys can show and hide it. */
export const BLOCK_ID = "photocard";

/**
 * Herdr docks a new mod under a random id. Rename this mod's one block to BLOCK_ID through
 * layout.set (the supported way to edit a layout), only when the id is Herdr's generated one
 * and nothing else refers to it. False while the block isn't in the layout yet (retry later).
 */
export function claimBlockId() {
  const plan = planBlockId(layout(), "photocard", BLOCK_ID);
  if (plan.status === "rename") run("layout.set", { layout: plan.layout });
  return plan.status !== "absent";
}

/** This panel's block id in the shown layout, whatever it is; null (with a warning) if absent. */
function panelId() {
  const { current } = planBlockId(layout(), "photocard", BLOCK_ID);
  if (!current) notify({ title: "Photocard", body: "Couldn't find the panel in this layout.", level: "warning" });
  return current;
}

/** Hides this panel's own block completely; the palette entry brings it back. */
export function hidePanel() {
  const id = panelId();
  if (id) run("layout.hide", { id });
}

/** The panel's last full width, so unfolding goes back to it. */
const WIDTH_KEY = "photocard.width";

export function rememberWidth(width) {
  localStorage.setItem(WIDTH_KEY, String(Math.round(width)));
}

/**
 * Folds the panel to a strip with a button that brings it back, like Herdr's own sidebar.
 * A resize is a click (kept in Herdr's layout state), so the layout file isn't edited.
 */
export function foldPanel() {
  const id = panelId();
  if (id) run("layout.resize", { id, px: RAIL_WIDTH });
}

export function unfoldPanel() {
  const id = panelId();
  if (id) run("layout.resize", { id, px: unfoldWidth(localStorage.getItem(WIDTH_KEY)) });
}

export function openSettings() {
  openOverlay({ mod: "photocard", kind: "dialog", width: 560, height: 740, props: { settings: true } });
}

export function icon(name, size) {
  return svg(`mods/photocard/icons/${name}.svg`).size(size).flex_none();
}

export function iconButton(t, id, name, label, onClick) {
  return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(7)
    .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(onClick).child(icon(name, 15));
}

export function button(t, id, label, iconName, onClick, primary = false) {
  return h_flex().id(id).h(30).px(12).gap(6).flex_none().items_center().rounded(8).border_1()
    .border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
    .text_size(12.5).text_color(primary ? t.solid_foreground : t.foreground)
    .cursor_pointer().hover((s) => s.opacity(0.88))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(onClick)
    .when(Boolean(iconName), (el) => el.child(icon(iconName, 14)))
    .child(label);
}

/** "#rrggbb" plus an alpha byte; other color forms pass through unchanged. */
export function withAlpha(color, alpha) {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? `${color}${alpha}` : color;
}

/** The card's holographic frame: a rounded rectangle painted with a theme gradient. */
export function framePaint(t, w, h, r) {
  const path = PathBuilder.fill()
    .move_to(r, 0).line_to(w - r, 0).arc_to(r, r, 0, false, true, w, r)
    .line_to(w, h - r).arc_to(r, r, 0, false, true, w - r, h)
    .line_to(r, h).arc_to(r, r, 0, false, true, 0, h - r)
    .line_to(0, r).arc_to(r, r, 0, false, true, r, 0)
    .close().build();
  const paint = Background.linear_gradient(150, t.accent, t.ansi13 ?? t.ansi9 ?? t.accent);
  return globalThis.window.paint_path(path, paint).absolute().top(0).left(0).size_full();
}
