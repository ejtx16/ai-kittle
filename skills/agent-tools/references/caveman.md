# Caveman

Official docs: <https://github.com/JuliusBrussee/caveman> (README and `INSTALL.md`). Read them when this page does not cover a case.

## What it is

A skill (plus hooks) that makes the agent answer like a caveman: no greetings, no filler, short sentences, all the technical detail kept. Code, commands and error messages stay exact. Shorter answers are faster to read and use fewer tokens. It is a third-party project, not from Anthropic or GitHub.

- Claude Code plugin id: `caveman@caveman`. npm CLI (optional extras): `@caveman-ai/cli`.
- The Claude Code plugin needs Node.js 18 or newer; the CLI needs 22.13 or newer.

## Check

```bash
claude plugin list
copilot plugin list
```

Look for `caveman`. In Claude Code a running session also shows a `[CAVEMAN]` badge in the status line.

## Install

| Agent | Commands |
| --- | --- |
| Claude Code | `claude plugin marketplace add JuliusBrussee/caveman` then `claude plugin install caveman@caveman --scope project` |
| Copilot CLI | `npx -y github:JuliusBrussee/caveman -- --only copilot --with-init` |

- Claude Code: `--scope project` turns it on for this project only, like the ai-kittle install. Leave it out to turn it on everywhere. Inside a session the same thing is `/plugin marketplace add JuliusBrussee/caveman` and `/plugin install caveman@caveman`.
- Copilot CLI: the command downloads and runs the installer from GitHub. It adds a session hook for Copilot CLI, and `--with-init` also writes repo-wide instructions. Tell the user this before running it; they can read the installer in the repository first.
- Other ways in the README (pinned `install.sh` / `install.ps1` one-liners, `npx @caveman-ai/cli@latest`, `npx skills add JuliusBrussee/caveman -g`) pipe or run code from the internet. Use them only if the user asks.

## Try it

Start a new session in the project and ask anything, for example *"Why does my npm install fail?"*. The answer comes back short. Then:

| Type | Does |
| --- | --- |
| `/caveman` | Turn it on, normal level |
| `/ultracave` | Even shorter |
| `/megacave` | Shortest |
| `/caveman-compress <file>` | Rewrite a notes file (for example `CLAUDE.md`) in caveman style to save tokens. It overwrites the file; commit first |
| "stop caveman" or "normal mode" | Back to normal replies |

Older names still work: `lite` and `full` mean caveman, `ultra` means ultracave, `wenyan*` means megacave.

Default level for every session: `~/.config/caveman/config.json` with `{"defaultMode": "ultracave"}`, or a `.caveman.json` in the project. `{"defaultMode": "off"}` keeps it installed but off.

## Good to know

- Caveman changes how the agent talks to you, not the code it writes. Commit messages and pull requests stay in normal English.
- It does drop to normal English for security warnings and steps where short wording could be misread.
- Beginners: try it after you are used to the normal replies. The full sentences are easier to learn from at first.

## Remove

| Agent | Commands |
| --- | --- |
| Claude Code | `claude plugin uninstall caveman@caveman --scope project` |
| Copilot CLI | `npx -y github:JuliusBrussee/caveman -- --uninstall` |

If you installed the npm CLI, run `npm uninstall -g @caveman-ai/cli` after the uninstall above.

## Stuck?

| Problem | Fix |
| --- | --- |
| Replies are still long | Start a new session; type `/caveman`. |
| Marketplace "already registered" | Skip that step; run only the install command. |
| Want it off for now | Say "stop caveman". |
