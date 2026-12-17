// The Session goal card under the photo: the agent you're looking at, its status, its task
// list and its sub-agents when the Claude Code hook has written them. Each list folds away
// from its heading and opens fully from its "+N more" row. Row heights come from GOAL_ROWS
// so the panel can reserve exactly this much room.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { GOAL_ROWS as R, cheerPoints, statusLabel } from "./session.js";
import { icon, withAlpha } from "./ui.js";

const SIDE = 14;
const NO_AGENT = "Focus an agent's pane to see its session.";
const NO_TASKS_HOOKED = "Tasks show here when Claude makes a plan.";
const NO_TASKS = (windows) => `To show Claude Code's tasks, run the installer with ${windows ? "-GoalHook" : "--goal-hook"}.`;

/**
 * `m`: { agent, title, status, elapsed, summary, view, subagents, cheer, hooked, windows, onFold, onOpen }
 * from the panel. `view` and `subagents` come from listLayout (`subagents` also has `running`);
 * `onFold(which)` and `onOpen(which)` make click handlers for "tasks" or "subagents". `width` and
 * `height` in px.
 */
export function goalCard(t, m, width, height) {
  return v_flex().id("pc-goal").w(width).h(height).flex_none().px(SIDE).py(R.pad).gap(R.gap).overflow_hidden()
    .rounded(14).border_1().border_color(withAlpha(t.accent, "59")).bg(t.surface).text_color(t.foreground)
    .children([header(t), ...rows(t, m, Math.max(0, width - SIDE * 2 - 2))]);
}

function rows(t, m, inner) {
  if (!m.agent) return [hint(t, NO_AGENT)];
  const hasTasks = m.summary.total > 0;
  const title = div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().child(m.title);
  const top = [chip(t, m), hasTasks
    ? foldable(t, "pc-goal-fold-tasks", R.title, m.view.folded, m.onFold("tasks"), [title])
    : h_flex().h(R.title).flex_none().child(title)];
  const helpers = subagents(t, m);
  if (!hasTasks) return [...top, ...(helpers.length ? helpers : [hint(t, m.hooked ? NO_TASKS_HOOKED : NO_TASKS(m.windows))])];
  const tasks = m.view.folded ? [] : [
    list("pc-goal-tasks", m.view, m.view.rows.map((task) => taskRow(t, task))),
    ...toggleRow(t, "pc-goal-tasks-more", m.view, m.onOpen("tasks")),
  ];
  return [...top, ...tasks, footer(t, m.summary, inner), ...(m.cheer ? [cheer(t, m.summary)] : []), ...helpers];
}

/** A row you click to fold or unfold the section under it, with an arrow saying which. */
function foldable(t, id, height, folded, onClick, children) {
  return h_flex().id(id).h(height).flex_none().gap(6).items_center().cursor_pointer()
    .hover((s) => s.opacity(0.8)).tooltip(folded ? "Show" : "Fold")
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(onClick)
    .children(children)
    .child(icon(folded ? "chevron-right" : "chevron-down", 13).text_color(t.dim));
}

/** The rows; once opened, all of them in a box that scrolls. */
function list(id, view, children) {
  const box = v_flex().gap(R.taskGap).flex_none().children(children);
  return view.open ? box.id(id).h(view.slots * R.task + (view.slots - 1) * R.taskGap).overflow_y_scrollbar() : box;
}

/** "+N more" opens the list, "Show less" puts it back. */
function toggleRow(t, id, view, onClick) {
  if (!view.toggle) return [];
  return [h_flex().id(id).h(R.more).flex_none().pl(23).gap(4).items_center().text_size(11).text_color(t.dim)
    .cursor_pointer().hover((s) => s.text_color(t.accent))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(onClick)
    .child(div().child(view.open ? "Show less" : `+${view.more} more`))
    .child(icon(view.open ? "chevron-up" : "chevron-down", 11))];
}

/** The sub-agents section, or nothing when no sub-agent is running or just finished. */
function subagents(t, m) {
  const view = m.subagents;
  if (!view || (!view.rows.length && !view.folded)) return [];
  const head = foldable(t, "pc-goal-fold-subagents", R.subHead, view.folded, m.onFold("subagents"), [
    div().flex_1().text_size(11).font_medium().text_color(t.muted).child("Sub-agents"),
    ...(view.running > 0 ? [div().text_size(10.5).text_color(t.accent).child(`${view.running} running`)] : []),
  ]);
  if (view.folded) return [head];
  return [head, list("pc-goal-subagents", view, view.rows.map((row) => subagentRow(t, row))),
    ...toggleRow(t, "pc-goal-subagents-more", view, m.onOpen("subagents"))];
}

function subagentRow(t, row) {
  const box = h_flex().size(15).flex_none().items_center().justify_center().rounded(4);
  const mark = row.running ? box.child(icon("zap", 14).text_color(t.accent))
    : box.bg(withAlpha(t.accent, "8c")).child(icon("check", 11).text_color(t.accent_foreground));
  const name = div().flex_1().min_w(0).truncate().text_size(12).child(row.name);
  return h_flex().h(R.task).flex_none().gap(8).items_center()
    .child(mark)
    .child(row.running ? name.font_medium() : name.text_color(t.dim))
    .child(div().flex_none().text_size(10.5).text_color(row.running ? t.accent : t.dim).child(row.time));
}

function header(t) {
  return h_flex().h(R.header).flex_none().gap(6).items_center()
    .child(icon("target", 14).text_color(t.accent))
    .child(div().flex_1().text_size(12.5).font_semibold().child("Session Goal"))
    .child(icon("sparkles", 13).text_color(t.accent));
}

function chip(t, m) {
  const color = t[m.status] ?? t.idle ?? t.accent;
  const label = m.summary.total ? `${statusLabel(m.status)} · ${m.summary.percent}%` : statusLabel(m.status);
  const dot = div().size(7).flex_none().rounded_full().bg(color);
  return h_flex().h(R.chip).flex_none().gap(8).items_center()
    .child(h_flex().h(R.chip).px(9).gap(6).items_center().rounded_full().bg(withAlpha(color, "26"))
      .child(m.status === "working" ? dot.loop("opacity", { from: 0.35, to: 1, period: 1400 }) : dot)
      .child(div().text_size(11.5).font_medium().child(label)))
    .child(div().flex_1())
    .when(Boolean(m.elapsed), (el) => el.child(div().text_size(11).text_color(t.dim).child(m.elapsed)));
}

function taskRow(t, task) {
  const done = task.status === "completed", active = task.status === "in_progress";
  const box = h_flex().size(15).flex_none().items_center().justify_center().rounded(4);
  const mark = done ? box.bg(t.accent).child(icon("check", 11).text_color(t.accent_foreground))
    : active ? box.child(icon("zap", 14).text_color(t.accent))
    : box.border_1().border_color(t.muted);
  const text = div().flex_1().min_w(0).truncate().text_size(12).child(task.text);
  return h_flex().h(R.task).flex_none().gap(8).items_center()
    .child(mark)
    .child(done ? text.text_color(t.dim).line_through() : active ? text.font_medium() : text.text_color(t.muted))
    .when(active, (el) => el.child(div().flex_none().text_size(10.5).text_color(t.accent).child("In progress…")));
}

function footer(t, summary, width) {
  const fill = Math.round((width * summary.percent) / 100);
  return v_flex().h(R.footer).flex_none().gap(6)
    .child(h_flex().h(16).gap(6).items_center()
      .child(icon("star", 12).text_color(t.accent))
      .child(div().flex_1().text_size(11.5).text_color(t.muted).child(`${summary.done}/${summary.total} tasks complete`))
      .child(div().text_size(11.5).font_semibold().text_color(t.accent).child(`${summary.percent}%`)))
    .child(div().h(8).w(width).rounded_full().bg(withAlpha(t.accent, "26"))
      .child(div().id("pc-goal-bar").h(8).w(fill).rounded_full().bg(t.accent)
        .transition("width", { duration: 600, easing: "ease-out" })));
}

function cheer(t, summary) {
  return h_flex().h(R.cheer).flex_none().gap(6).items_center().text_size(11.5).text_color(t.muted)
    .child(icon("heart", 12).text_color(t.accent))
    .child(div().child("Goal bonus:"))
    .child(div().font_semibold().text_color(t.accent).child(`+${cheerPoints(summary)}`))
    .child(div().child("cheer points"));
}

function hint(t, text) {
  return div().h(R.hint).flex_none().overflow_hidden().text_size(11).text_color(t.dim).child(text);
}
