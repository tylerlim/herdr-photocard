#!/usr/bin/env sh
# Installs (or updates) the Photocard mod into the Herdr app.
# Your photos live in <app home>/photocard/photos and are never touched.
#   sh scripts/install.sh [--copy-layout | --no-layout-copy] [--goal-hook | --no-goal-hook]
set -eu

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
source_dir="$here/../mods/photocard"
app_home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
claude_settings="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json"
layout_copy=ask
goal_hook=ask
for arg in "$@"; do
  case "$arg" in
    --copy-layout) layout_copy=yes ;;
    --no-layout-copy) layout_copy=no ;;
    --goal-hook) goal_hook=yes ;;
    --no-goal-hook) goal_hook=no ;;
    *) echo "usage: sh scripts/install.sh [--copy-layout | --no-layout-copy] [--goal-hook | --no-goal-hook]" >&2; exit 2 ;;
  esac
done

if [ ! -d "$app_home/mods" ]; then
  echo "Herdr app folder not found at $app_home. Install and start the Herdr app first." >&2
  exit 1
fi

target="$app_home/mods/photocard"
staging="$app_home/.photocard-staging"
previous="$app_home/.photocard-old"

confirm_layout_copy() {
  case "$layout_copy" in
    yes) return 0 ;;
    no) return 1 ;;
  esac
  [ -t 0 ] || return 1
  printf "Herdr is showing its built-in '%s' layout, where new panels can't dock. Switch to your own copy of it? Ctrl+Shift+L switches back [Y/n] " "$1"
  read -r answer || answer=n
  case "$answer" in [Nn]*) return 1 ;; esac
  return 0
}

confirm_goal_hook() {
  case "$goal_hook" in
    yes) return 0 ;;
    no) return 1 ;;
  esac
  [ -t 0 ] || return 1
  echo "The Session goal card can show Claude Code's task list. That needs a small hook in Claude Code's"
  echo "settings ($claude_settings): it runs only when Claude changes its tasks and only writes $app_home/photocard/goals."
  printf "Add it? You can remove it any time with the uninstaller [y/N] "
  read -r answer || answer=n
  case "$answer" in [Yy]*) return 0 ;; esac
  return 1
}

# Node 18 or newer runs the hook. Without it the card still shows each agent's live status.
has_node() {
  command -v node >/dev/null 2>&1 &&
    node -e "process.exit(+process.versions.node.split('.')[0] >= 18 ? 0 : 1)" >/dev/null 2>&1
}

has_docked_layout() {
  for file in "$app_home"/layouts/*.json; do
    [ -f "$file" ] || continue
    name=$(basename "$file" .json)
    case "$name" in main|terminals|win98) continue ;; esac
    if grep -Eq '"mod"[[:space:]]*:[[:space:]]*"photocard"' "$file" 2>/dev/null; then
      return 0
    fi
  done
  return 1
}

# The layout Herdr is showing, or nothing when it isn't running.
shown_layout() {
  herdr-app status 2>/dev/null | sed -n 's/^ *"layout": *"\([^"]*\)".*/\1/p' | head -n 1
}

# Herdr docks a mod by itself only the first time it sees its folder, and keeps the names it has
# seen in seen.json. Called while Herdr runs, so a folder already on disk has been seen.
seen_by_herdr() {
  if [ -e "$target" ] || [ -L "$target" ]; then return 0; fi
  grep -q '"photocard"' "$app_home/seen.json" 2>/dev/null
}

# Adds the panel at the end of the layout's outermost row, where Herdr docks a new mod placed on
# the right. Says why on stderr when it can't.
add_panel_block() {
  file="$app_home/layouts/$1.json"
  if [ ! -f "$file" ]; then echo "Couldn't add the panel to your '$1' layout: $file wasn't found." >&2; return 1; fi
  grep -Eq '"mod"[[:space:]]*:[[:space:]]*"photocard"' "$file" && return 0
  # Run each candidate: on Windows, python3 can be a store shortcut that only prints a hint.
  python=""
  for candidate in python3 python; do
    if "$candidate" -c "import json" >/dev/null 2>&1; then python=$candidate; break; fi
  done
  if [ -z "$python" ]; then echo "Couldn't add the panel to your '$1' layout: that needs Python." >&2; return 1; fi
  "$python" - "$file" "$file.photocard-tmp" "$source_dir/mod.json" "$1" <<'EOF' || return 1
import json, sys

path, temp, mod_json, name = sys.argv[1:5]

def fail(why):
    sys.exit("Couldn't add the panel to your '%s' layout: %s." % (name, why))

def nodes(root):
    """Every node of the tree, outermost first."""
    level = [root] if isinstance(root, dict) else []
    while level:
        yield from level
        level = [c for n in level if isinstance(n.get("children"), list) for c in n["children"] if isinstance(c, dict)]

try:
    with open(path, encoding="utf-8-sig") as f:
        layout = json.load(f)
except ValueError:
    fail("it couldn't be read as JSON")
with open(mod_json, encoding="utf-8-sig") as f:
    size = json.load(f)["size"]

if any(n.get("id") == "photocard" for n in nodes(layout)):
    fail("another part of it already has the id 'photocard'")
row = next((n for n in nodes(layout) if n.get("type") == "row" and isinstance(n.get("children"), list)), None)
if row is None:
    fail("it has no row to put the panel in")
row["children"].append({"id": "photocard", "type": "block", "content": {"mod": "photocard"}, "size": {"px": size}})
with open(temp, "w", encoding="utf-8") as f:
    f.write(json.dumps(layout, indent=2, ensure_ascii=False) + "\n")
EOF
  mv -f "$file.photocard-tmp" "$file"
}

# A new mod docks itself into the shown layout, but Herdr's own layouts are read-only.
# Check whenever Photocard isn't in any personal layout yet, not only on the first copy: a
# non-interactive first run or a closed app leaves the mod on disk without docking it. Once it
# is docked somewhere, --copy-layout changes nothing: another copy wouldn't have the panel.
add_panel_to_copy=no
if command -v herdr-app >/dev/null 2>&1 && ! has_docked_layout; then
  layout=$(shown_layout)
  case "$layout" in
    "") echo "Herdr isn't running. Start it before installing so the panel can dock on the right." >&2 ;;
    main|terminals|win98)
      if confirm_layout_copy "$layout"; then
        seen=no
        if seen_by_herdr; then seen=yes; fi
        if herdr-app do layout.clone "{\"name\":\"$layout\"}" >/dev/null; then
          echo "Switched to your own copy of the '$layout' layout (Ctrl+Shift+L switches layouts)."
          sleep 1
          add_panel_to_copy=$seen
        else
          echo "Couldn't copy the '$layout' layout." >&2
        fi
      else
        echo "The panel can't dock into the built-in '$layout' layout, so it won't appear (and its palette commands won't work) until you switch to a personal layout. Run again with --copy-layout, or run 'Duplicate layout' from the palette." >&2
      fi ;;
  esac
fi

# Stage outside mods/ and swap folders with two renames, so the app never loads a half-copied
# mod and the mod is never missing from a layout that shows it.
# rm -rf on a link removes only the link, never a developer's live copy behind it.
rm -rf "$staging" "$previous"
cp -R "$source_dir" "$staging"
if [ -e "$target" ] || [ -L "$target" ]; then mv "$target" "$previous"; fi
mv "$staging" "$target"
rm -rf "$previous"

mkdir -p "$app_home/photocard/photos"
echo "Installed Photocard to $target"

# Herdr has seen Photocard already, so it won't dock it into the new copy: add the block here,
# now that the mod is in place (a layout naming a missing mod can make Herdr fall back).
if [ "$add_panel_to_copy" = yes ]; then
  copy=$(shown_layout)
  case "$copy" in
    ""|main|terminals|win98)
      copy="$layout-copy"
      echo "Couldn't add the panel to your '$copy' layout: Herdr isn't showing it." >&2
      added=no ;;
    *) if add_panel_block "$copy"; then added=yes; else added=no; fi ;;
  esac
  if [ "$added" = yes ]; then
    echo "Added the panel to your '$copy' layout."
  else
    echo "Herdr docks a mod by itself only the first time it sees it, so add {\"id\": \"photocard\", \"type\": \"block\", \"content\": {\"mod\": \"photocard\"}} to the \"children\" of a row in $app_home/layouts/$copy.json, or switch to the built-in Herdr layout with Ctrl+Shift+L and run this again with --copy-layout." >&2
  fi
fi

if command -v herdr-app >/dev/null 2>&1; then
  herdr-app check "$target"
fi
# Claude Code's task list on the Session goal card: opt-in, because it edits Claude Code's settings.
setup="$target/hook/setup.mjs"
if ! has_node; then
  [ "$goal_hook" = yes ] && echo "Node.js 18 or newer wasn't found, so Claude Code's task list can't be connected." >&2
  echo "Session goal card: shows each agent's live status. Install Node.js 18+ and run again with --goal-hook to add Claude Code's task list."
elif [ "$(node "$setup" status --app-home "$app_home")" = connected ]; then
  if result=$(node "$setup" install --app-home "$app_home"); then
    echo "Session goal card: $result"
  else
    echo "Couldn't refresh Claude Code's hook (see above). It still points at the previous copy." >&2
  fi
elif confirm_goal_hook; then
  node "$setup" install --app-home "$app_home" ||
    echo "Couldn't add the hook (see above). The card still shows live status." >&2
else
  echo "Session goal card: shows each agent's live status. Run again with --goal-hook to add Claude Code's task list."
fi

echo "Add photos: drop them on the panel, use the gear > Add photos, or copy them to $app_home/photocard/photos"
