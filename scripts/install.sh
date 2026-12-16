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

# A new mod docks itself into the shown layout, but Herdr's own layouts are read-only.
# Check whenever Photocard isn't in any personal layout yet (or --copy-layout was asked for),
# not only on the first copy: a non-interactive first run or a closed app leaves the mod on
# disk without docking it.
if command -v herdr-app >/dev/null 2>&1 && { [ "$layout_copy" = yes ] || ! has_docked_layout; }; then
  layout=$(herdr-app status 2>/dev/null | sed -n 's/^ *"layout": *"\([^"]*\)".*/\1/p' | head -n 1)
  case "$layout" in
    "") echo "Herdr isn't running. Start it before installing so the panel can dock on the right." >&2 ;;
    main|terminals|win98)
      if confirm_layout_copy "$layout"; then
        if herdr-app do layout.clone "{\"name\":\"$layout\"}" >/dev/null; then
          echo "Switched to your own copy of the '$layout' layout (Ctrl+Shift+L switches layouts)."
          sleep 1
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
