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
agy plugin list
```

Look for `caveman`. For Copilot, Cursor and Codex, the installer's hook shows it is there: `~/.copilot/hooks/caveman.json`, `~/.cursor/caveman/`, `~/.codex/caveman/`. In Claude Code a running session also shows a `[CAVEMAN]` badge in the status line.

## Install

| Agent | Commands |
| --- | --- |
| Claude Code | `claude plugin marketplace add JuliusBrussee/caveman` then `claude plugin install caveman@caveman --scope project` |
| Copilot CLI | `npx -y github:JuliusBrussee/caveman -- --only copilot --with-init` |
| Cursor CLI | `npx -y github:JuliusBrussee/caveman -- --only cursor` |
| Antigravity CLI (`agy`) | `npx -y github:JuliusBrussee/caveman -- --only antigravity-cli` |
| Codex CLI | `npx -y github:JuliusBrussee/caveman -- --only codex` |

- Claude Code: `--scope project` turns it on for this project only, like the ai-kittle install. Leave it out to turn it on everywhere. Inside a session the same thing is `/plugin marketplace add JuliusBrussee/caveman` and `/plugin install caveman@caveman`.
- Copilot CLI: the command downloads and runs the installer from GitHub. It adds a session hook for Copilot CLI, and `--with-init` also writes repo-wide instructions. Tell the user this before running it; they can read the installer in the repository first.
- Cursor, Antigravity and Codex CLI: the same installer, and it installs for **all projects** (your user account), not just this one. Say so in the plan. Add `--dry-run` at the end to print what it would do and write nothing.
  - Cursor: skills, three helper agents in `~/.cursor/agents/` and a session hook in `~/.cursor/hooks.json`.
  - Antigravity: a `caveman` plugin, added with `agy plugin install`. `defaultMode` (below) does not reach it.
  - Codex: skills and a session hook in `~/.codex/hooks.json`. Codex asks you to approve new hooks: type `/hooks` in Codex once and trust the caveman one. Codex starts skills with `$`, so type `$caveman`, not `/caveman`.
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
| Antigravity CLI | `agy plugin uninstall caveman` |
| Copilot, Cursor or Codex CLI | `npx -y github:JuliusBrussee/caveman -- --uninstall` |

The `--uninstall` command removes Caveman from **every** AI tool on the computer, Claude Code included. Tell the user before running it, and show the list first with `--uninstall --dry-run`.

It leaves the skills it added for Copilot, Cursor and Codex. To remove those too: `npx skills remove JuliusBrussee/caveman -g` (lists them and asks first).

If you installed the npm CLI, run `npm uninstall -g @caveman-ai/cli` after the uninstall above.

## Stuck?

| Problem | Fix |
| --- | --- |
| Replies are still long | Start a new session; type `/caveman`. |
| Marketplace "already registered" | Skip that step; run only the install command. |
| `npm error code EALLOWGIT` (npm 12 or newer) | Put `--allow-git=root` after `npx`: `npx --allow-git=root -y github:JuliusBrussee/caveman -- --only <agent>`. |
| Want it off for now | Say "stop caveman". |
