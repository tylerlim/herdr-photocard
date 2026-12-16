# Contributing to Photocard

Thanks for helping. Bug reports, fixes and small improvements are all welcome.

## Before you start

- **Bugs:** open an issue with the bug template. Include your Herdr app version and the
  output of `herdr-app status`.
- **Bigger changes** (new settings, a new layout of the panel): open an issue first, so
  we can agree on the idea before you build it.

## Working on it

You need the Herdr desktop app (0.1.21 or newer) and Node.js 22.5 or newer (for the tests).

1. Fork the repo and create a branch.
2. Install your working copy into Herdr. Run `scripts/install.ps1` or
   `scripts/install.sh` again after each change. Herdr reloads the mod on its own.
3. Keep Herdr-free logic in `mods/photocard/logic.js` or `slideshow.js`, and write a
   test for it in `tests/`. The views (`panel.js`, `settings.js`) stay thin.
4. Before you open a pull request:
   ```sh
   npm test
   npm run coverage
   herdr-app check ~/.config/herdr-app/mods/photocard
   ```
5. If what the person sees or does changes, update `README.md` and `RECIPE.md`. If the
   panel looks different, update `preview.png` too, using sample art only.

## Style

- Plain JavaScript modules, two-space indent, double quotes.
- Follow the rules in the Herdr app's `AGENTS.md`:
  - Don't keep a `cx` to use later.
  - Animate with `.transition` / `.loop`, not timers.
  - Guard side effects with `checking()`.
- Commit messages use [Conventional Commits](https://www.conventionalcommits.org/), for
  example `fix: keep the photo when the folder changes`.

## Privacy

Never commit personal photos or screenshots that show your own spaces, paths or
agents. The `photos/` folder is ignored on purpose.

By contributing, you agree that your contribution is licensed under the MIT License.
