// Adds or removes Photocard's hooks in a Claude Code settings object. Pure: the caller reads
// and writes the file. Photocard's handlers are recognised by the script name in their
// command, so other hooks (even in the same matcher group) are never touched.

export const HOOK_SCRIPT = "photocard-goal.mjs";
export const TOOL_MATCHER = "TaskCreate|TaskUpdate|TodoWrite";
const TOOL_TIMEOUT = 10;
const END_TIMEOUT = 1; // SessionEnd hooks share a 1.5 s budget; ours only deletes a file
const EVENTS = ["PostToolUse", "SessionEnd"];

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
 * Settings with Photocard's PostToolUse and SessionEnd hooks running `command`. An existing
 * install is updated where it is (the same object when nothing changes); otherwise the hooks
 * are added at the end of each event's list.
 */
export function withGoalHooks(settings, command) {
  checkShape(settings ?? {});
  if (hasGoalHooks(settings)) {
    const updated = mapOurs(settings, (handler, event) =>
      ({ ...handler, command, timeout: event === "SessionEnd" ? END_TIMEOUT : TOOL_TIMEOUT }));
    return JSON.stringify(updated) === JSON.stringify(settings) ? settings : updated;
  }
  const base = withoutGoalHooks(settings ?? {});
  const hooks = { ...(base.hooks ?? {}) };
  hooks.PostToolUse = [...(hooks.PostToolUse ?? []),
    { matcher: TOOL_MATCHER, hooks: [{ type: "command", command, timeout: TOOL_TIMEOUT }] }];
  hooks.SessionEnd = [...(hooks.SessionEnd ?? []),
    { hooks: [{ type: "command", command, timeout: END_TIMEOUT }] }];
  return { ...base, hooks };
}

function mapOurs(settings, change) {
  const hooks = { ...settings.hooks };
  for (const event of EVENTS) {
    hooks[event] = hooks[event].map((group) => (Array.isArray(group?.hooks) && group.hooks.some(isOurs)
      ? { ...group, hooks: group.hooks.map((h) => (isOurs(h) ? change(h, event) : h)) }
      : group));
  }
  return { ...settings, hooks };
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

/** True when both of Photocard's hooks are present. */
export function hasGoalHooks(settings) {
  const has = (event) => Array.isArray(settings?.hooks?.[event])
    && settings.hooks[event].some((g) => Array.isArray(g?.hooks) && g.hooks.some(isOurs));
  return has("PostToolUse") && has("SessionEnd");
}
