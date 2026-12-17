// The Session goal card under the photo: the agent you're looking at, its status, its task
// list and its sub-agents when the Claude Code hook has written them. Row heights come from GOAL_ROWS so
// the panel can reserve exactly this much room.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { GOAL_ROWS as R, cheerPoints, statusLabel } from "./session.js";
import { icon, withAlpha } from "./ui.js";

const SIDE = 14;
const NO_AGENT = "Focus an agent's pane to see its session.";
const NO_TASKS_HOOKED = "Tasks show here when Claude makes a plan.";
const NO_TASKS = (windows) => `To show Claude Code's tasks, run the installer with ${windows ? "-GoalHook" : "--goal-hook"}.`;

/**
 * `m`: { agent, title, status, elapsed, summary, view: { rows, more }, subagents: { rows, more, running },
 * cheer, hooked, windows } from the panel; `width` and `height` in px.
 */
export function goalCard(t, m, width, height) {
  return v_flex().id("pc-goal").w(width).h(height).flex_none().px(SIDE).py(R.pad).gap(R.gap).overflow_hidden()
    .rounded(14).border_1().border_color(withAlpha(t.accent, "59")).bg(t.surface).text_color(t.foreground)
    .children([header(t), ...rows(t, m, Math.max(0, width - SIDE * 2 - 2))]);
}

function rows(t, m, inner) {
  if (!m.agent) return [hint(t, NO_AGENT)];
  const top = [chip(t, m), div().h(R.title).flex_none().truncate().text_size(13.5).font_semibold().child(m.title)];
  const helpers = subagents(t, m.subagents);
  if (!m.summary.total) return [...top, ...(helpers.length ? helpers : [hint(t, m.hooked ? NO_TASKS_HOOKED : NO_TASKS(m.windows))])];
  const list = v_flex().gap(R.taskGap).flex_none().children(m.view.rows.map((task) => taskRow(t, task)));
  return [...top, list, ...moreRow(t, m.view.more), footer(t, m.summary, inner), ...(m.cheer ? [cheer(t, m.summary)] : []), ...helpers];
}

function moreRow(t, more) {
  return more > 0 ? [div().h(R.more).flex_none().pl(23).text_size(11).text_color(t.dim).child(`+${more} more`)] : [];
}

/** The sub-agents section, or nothing when no sub-agent is running or just finished. */
function subagents(t, view) {
  if (!view?.rows.length) return [];
  const head = h_flex().h(R.subHead).flex_none().gap(6).items_center()
    .child(div().flex_1().text_size(11).font_medium().text_color(t.muted).child("Sub-agents"))
    .when(view.running > 0, (el) => el.child(div().text_size(10.5).text_color(t.accent).child(`${view.running} running`)));
  const list = v_flex().gap(R.taskGap).flex_none().children(view.rows.map((row) => subagentRow(t, row)));
  return [head, list, ...moreRow(t, view.more)];
}

function subagentRow(t, row) {
  const box = h_flex().size(15).flex_none().items_center().justify_center().rounded(4);
  const mark = row.running ? box.child(icon("zap", 14).text_color(t.accent))
    : box.bg(withAlpha(t.accent, "8c")).child(icon("check", 11).text_color(t.accent_foreground));
  const name = div().flex_1().min_w(0).truncate().text_size(12).child(row.name);
  return h_flex().h(R.task).gap(8).items_center()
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
  return h_flex().h(R.task).gap(8).items_center()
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
