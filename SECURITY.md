# Security

Photocard runs inside the Herdr desktop app with your user's rights. Its file and
program access is listed under "What it can do on your computer" in the README:
- it reads and writes under `~/.config/herdr-app/photocard/`
- it can run a file manager, or a copy command for files outside your home folder
- it renames, hides and shows its own layout block

## Reporting a problem

If you find a way to make Photocard run a command, or read or write files it
shouldn't (for example through a crafted file name), please **don't open a public
issue**. Use GitHub's private vulnerability reporting instead: **Security › Report a
vulnerability** on this repository.

Please include the Herdr app version, your OS and the steps to reproduce. You'll get a
reply within a week.

## Supported versions

Only the latest release gets fixes.
