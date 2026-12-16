#!/usr/bin/env sh
# Installs (or updates) the Photocard mod into the Herdr app.
# Your photos live in <app home>/photocard/photos and are never touched.
#   sh scripts/install.sh [--copy-layout | --no-layout-copy]
set -eu

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
source_dir="$here/../mods/photocard"
app_home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
layout_copy=ask
case "${1:-}" in
  --copy-layout) layout_copy=yes ;;
  --no-layout-copy) layout_copy=no ;;
  "") ;;
  *) echo "usage: sh scripts/install.sh [--copy-layout | --no-layout-copy]" >&2; exit 2 ;;
esac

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

# A new mod docks itself into the shown layout, but Herdr's own layouts are read-only.
if [ ! -e "$target" ] && command -v herdr-app >/dev/null 2>&1; then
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
        echo "The panel can't dock into the built-in '$layout' layout. To show it: run 'Duplicate layout' from the palette, delete $target, then run this installer again." >&2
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
echo "Add photos: drop them on the panel, use the gear > Add photos, or copy them to $app_home/photocard/photos"
