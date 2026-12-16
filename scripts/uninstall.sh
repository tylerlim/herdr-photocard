#!/usr/bin/env sh
# Removes the Photocard mod from the Herdr app: its panel in your own layouts, its Claude Code hook,
# then the mod folder.
# Your photos stay in <app home>/photocard unless you pass --remove-photos.
#   sh scripts/uninstall.sh [--remove-photos]
set -eu

app_home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
claude_settings="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json"
remove_photos=0
case "${1:-}" in
  --remove-photos) remove_photos=1 ;;
  "") ;;
  *) echo "usage: sh scripts/uninstall.sh [--remove-photos]" >&2; exit 2 ;;
esac

if [ ! -d "$app_home/mods" ]; then
  echo "Herdr app folder not found at $app_home." >&2
  exit 1
fi

# Run each candidate: on Windows, python3 can be a store shortcut that only prints a hint.
python=""
for candidate in python3 python; do
  if "$candidate" -c "import json" >/dev/null 2>&1; then python=$candidate; break; fi
done

# A backup name that never replaces an older backup.
backup_path() {
  if [ -e "$1.old-photocard" ]; then echo "$1.old-photocard-$(date +%Y%m%d%H%M%S)"; else echo "$1.old-photocard"; fi
}

# 1. Take the panel out of your own layouts first: a layout whose mod is missing can make Herdr
#    fall back to its default layout. The mod stays installed until every layout is clean.
unfinished=""
for file in "$app_home"/layouts/*.json; do
  [ -f "$file" ] || continue
  name=$(basename "$file" .json)
  case "$name" in main|terminals|win98) continue ;; esac
  grep -Eq '"mod"[[:space:]]*:[[:space:]]*"photocard"' "$file" || continue
  if [ -z "$python" ]; then
    echo "Layout '$name' shows the Photocard panel and needs Python to change; left unchanged." >&2
    unfinished="$unfinished $name"
    continue
  fi
  temp="$file.photocard-tmp"
  # Writes the cleaned layout to $temp; exits non-zero (writing nothing) unless it comes out clean.
  if "$python" - "$file" "$temp" <<'EOF'
import json, sys

path, temp = sys.argv[1], sys.argv[2]
with open(path, encoding="utf-8-sig") as f:
    layout = json.load(f)
removed = []

def is_block(node):
    return isinstance(node, dict) and isinstance(node.get("content"), dict) and node["content"].get("mod") == "photocard"

def strip(node):
    """Drops Photocard blocks from every list of nodes (never a list's only node), noting their ids."""
    if isinstance(node, dict):
        for key, value in list(node.items()):
            if isinstance(value, list):
                kept = [v for v in value if not is_block(v)]
                if kept and len(kept) < len(value):
                    removed.extend(str(v.get("id")) for v in value if is_block(v))
                    node[key] = kept
        children = node.values()
    elif isinstance(node, list):
        children = node
    else:
        return
    for value in children:
        strip(value)

strip(layout)
out = json.dumps(layout, indent=2, ensure_ascii=False) + "\n"
# Clean means nothing mentions the mod or the removed blocks any more (an option patch or a
# stack can name a block by id, and a block that is its list's only node stays).
if not removed or any(json.dumps(name) in out for name in removed + ["photocard"]):
    sys.exit(3)
with open(temp, "w", encoding="utf-8") as f:
    f.write(out)
EOF
  then
    backup=$(backup_path "$file")
    cp -p "$file" "$backup"
    mv -f "$temp" "$file"
    echo "Removed the panel from layout '$name' (previous file kept as $(basename "$backup"))."
  else
    rm -f "$temp"
    echo "Layout '$name' still needs Photocard after removing its block; left unchanged." >&2
    unfinished="$unfinished $name"
  fi
done

if [ -n "$unfinished" ]; then
  echo "Photocard is still installed, because these layouts use it:$unfinished." >&2
  echo "Remove the block with \"mod\": \"photocard\" from each (and anything naming its id), then run this again." >&2
  exit 1
fi

# 2. The Claude Code hook, before the script it runs is deleted. Only Photocard's own entries go.
if [ -f "$claude_settings" ] && grep -q 'photocard-goal.mjs' "$claude_settings"; then
  setup=""
  for candidate in "$here/../mods/photocard/hook/setup.mjs" "$app_home/mods/photocard/hook/setup.mjs"; do
    if [ -f "$candidate" ]; then setup=$candidate; break; fi
  done
  if [ -z "$setup" ] || ! command -v node >/dev/null 2>&1 || ! node "$setup" uninstall --app-home "$app_home"; then
    echo "Photocard is still installed, because its hook is still in $claude_settings." >&2
    echo "Remove the entries whose command runs photocard-goal.mjs (under PostToolUse and SessionEnd), then run this again." >&2
    exit 1
  fi
fi

# 3. The mod itself, and any half-finished install or update. rm -rf on a link removes only the link.
rm -rf "$app_home/.photocard-staging" "$app_home/.photocard-old"
if [ -e "$app_home/mods/photocard" ] || [ -L "$app_home/mods/photocard" ]; then
  rm -rf "$app_home/mods/photocard"
  echo "Removed $app_home/mods/photocard"
else
  echo "Photocard isn't installed in $app_home/mods."
fi

# 4. Your photos, only when asked. Session goal files are only working state, so they go now.
rm -rf "$app_home/photocard/goals"
if [ "$remove_photos" = 1 ]; then
  if [ -d "$app_home/photocard" ]; then
    rm -rf "$app_home/photocard"
    echo "Removed your Photocard photos in $app_home/photocard"
  fi
elif [ -d "$app_home/photocard" ]; then
  echo "Your photos are still in $app_home/photocard/photos. Delete that folder, or run again with --remove-photos."
fi
echo "Layouts you copied for the panel stay yours: Ctrl+Shift+L switches layouts."
