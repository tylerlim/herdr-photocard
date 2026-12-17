// Adds or removes Photocard's hooks in a Claude Code settings object. Pure: the caller reads
// and writes the file. Photocard's handlers are recognised by the script name in their
// command, so other hooks (even in the same matcher group) are never touched.

export const HOOK_SCRIPT = "photocard-goal.mjs";
export const TOOL_MATCHER = "TaskCreate|TaskUpdate|TodoWrite";
const TOOL_TIMEOUT = 10;
const END_TIMEOUT = 1; // SessionEnd hooks share a 1.5 s budget; ours only deletes a file
// Each event Photocard listens to, in the order a new install adds them.
const HOOKS = Object.freeze([
  { event: "PostToolUse", matcher: TOOL_MATCHER, timeout: TOOL_TIMEOUT },
  { event: "SessionEnd", timeout: END_TIMEOUT },
  { event: "SubagentStart", timeout: TOOL_TIMEOUT },
  { event: "SubagentStop", timeout: TOOL_TIMEOUT },
]);
const EVENTS = HOOKS.map((h) => h.event);

/**
 * The command Claude Code runs: node with the script path in forward slashes. Single quotes
 * keep bash and PowerShell from expanding `$` or backticks; a path with a quote in it gets
 * double quotes instead.
 */
export function hookCommand(scriptPath) {
  const path = String(scriptPath).replace(/\\/g, "/");
  return path.includes("'") ? `node "${path}"` : `node '${path}'`;
}

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Throws unless Photocard knows how to add its hooks without rewriting anything else. */
function checkShape(settings) {
  const ok = isPlainObject(settings)
    && (settings.hooks === undefined || (isPlainObject(settings.hooks)
      && EVENTS.every((event) => settings.hooks[event] === undefined || Array.isArray(settings.hooks[event]))));
  if (!ok) throw new Error("Claude Code's hooks section has an unexpected shape");
}

function isOurs(handler) {
  return typeof handler?.command === "string" && handler.command.includes(HOOK_SCRIPT);
}

/**
 * Settings with all of Photocard's hooks running `command`. Hooks already there are updated
 * where they are and missing ones are added at the end of their event's list, so an older
 * install gains new events on update. The same object comes back when nothing changes.
 */
export function withGoalHooks(settings, command) {
  checkShape(settings ?? {});
  const base = hasAnyGoalHook(settings) ? settings : withoutGoalHooks(settings ?? {});
  const hooks = { ...(base.hooks ?? {}) };
  for (const { event, matcher, timeout } of HOOKS) {
    const groups = hooks[event] ?? [];
    hooks[event] = groups.some(hasOurs)
      ? groups.map((group) => (hasOurs(group)
        ? { ...group, hooks: group.hooks.map((h) => (isOurs(h) ? { ...h, command, timeout } : h)) }
        : group))
      : [...groups, { ...(matcher && { matcher }), hooks: [{ type: "command", command, timeout }] }];
  }
  const next = { ...base, hooks };
  return JSON.stringify(next) === JSON.stringify(settings) ? settings : next;
}

function hasOurs(group) {
  return Array.isArray(group?.hooks) && group.hooks.some(isOurs);
}

/** Settings without Photocard's hooks; groups and events left empty by that are dropped. */
export function withoutGoalHooks(settings) {
  if (!isPlainObject(settings?.hooks)) return settings ?? {};
  let changed = false;
  const hooks = {};
  for (const [event, groups] of Object.entries(settings.hooks)) {
    if (!Array.isArray(groups)) {
      hooks[event] = groups;
      continue;
    }
    const kept = [];
    for (const group of groups) {
      const handlers = Array.isArray(group?.hooks) ? group.hooks : null;
      if (!handlers || !handlers.some(isOurs)) {
        kept.push(group);
        continue;
      }
      changed = true;
      const rest = handlers.filter((h) => !isOurs(h));
      if (rest.length) kept.push({ ...group, hooks: rest });
    }
    if (kept.length) hooks[event] = kept;
    else changed = true;
  }
  if (!changed) return settings;
  if (Object.keys(hooks).length) return { ...settings, hooks }; // spreading keeps "hooks" where it was
  const { hooks: _dropped, ...rest } = settings;
  return rest;
}

const hasIn = (settings, event) => Array.isArray(settings?.hooks?.[event]) && settings.hooks[event].some(hasOurs);

/** True when every one of Photocard's hooks is present. */
export function hasGoalHooks(settings) {
  return EVENTS.every((event) => hasIn(settings, event));
}

/** True when any of Photocard's hooks is present: it's connected, perhaps from an older version. */
export function hasAnyGoalHook(settings) {
  return EVENTS.some((event) => hasIn(settings, event));
}
