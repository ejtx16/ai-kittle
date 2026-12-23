---
name: update
description: Update the ai-kittle plugin in Claude Code and GitHub Copilot CLI in one go, explained for beginners - checks the computer first (Node.js, npm, git, Claude Code or Copilot CLI, Git Bash and PowerShell policy on Windows; Windows, macOS, Linux, WSL), checks which tools and installs are on this computer, compares them with the latest version, refreshes the plugin catalog, updates every install, then (after a restart) brings a project's guard hooks, rules and skill copies up to date for every AI tool set up there (Claude Code, Copilot, Cursor, Antigravity, Codex). Use whenever the user says "update the plugin", "update ai-kittle", "upgrade", "get the latest version", "is my plugin up to date", "what version do I have", "the new guard is not working in my project", "refresh the hooks", "check my computer", "what do I need to install", "is my setup ok", "running scripts is disabled", or pastes an "already registered" or outdated-version message - even if they only name one of the two tools.
---

# update

Update this plugin for Claude Code and Copilot CLI, and refresh the files it put into a project. The user may be new to terminals: say what each step does in one plain sentence, show versions as "0.8.0 -> 0.9.0", and never show raw JSON.

## Setup

- `U="<SKILL_DIR>/scripts/update.js"`, where `SKILL_DIR` is the directory containing this SKILL.md. Every command is `node "$U" ...`, the same on Windows, macOS and Linux.
- Arguments: `claude`, `copilot` or `both` (default) limit the tools, passed as `--tools <value>`. `check` only reports. `doctor` runs only the computer check (Step 1, first part). `refresh` skips straight to Step 4.

## Step 1 - Check

```bash
node "$U" check --tools both
```

The JSON starts with `env`, the computer check (also available alone as `node "$U" doctor`): `ready`, and `checks[]` with `label`, `status` (`ok`, `warn`, `fail`, `info`), `found`, `need`, `why` and `fix`, the fix already written for this operating system (Windows, macOS, Linux or WSL).

- Any `fail`: show those checks first as "Missing: Node.js 18 or newer. Why: ... Fix: ...", and stop; nothing can update until they are fixed. Do not run the fix commands yourself unless the user asks: most need an installer or a new terminal.
- Any `warn`: list them after the version table, one line each with the fix. They do not block the update.
- Leave `ok` and `info` out unless the user asked for the doctor alone; then show the whole list as a table.

Then `running` (the version of this copy), `latest` (published version, empty when offline), and per tool: `present` (the CLI is on this computer), `installs[]` (`scope`, `version`, `project`, `status`) and `hint` (the install command when the plugin is missing).

Report in a short table: tool, where it is installed (all projects, or the project folder name), installed version, latest version, status. Then:

- A tool that is not `present`: one line, "Copilot CLI is not on this computer, skipped."
- A tool with no installs: show its `hint` and ask whether to install; do not install without a yes.
- Every install `up to date`, or the user asked only to check: stop here. When `latest` is empty, say the latest version could not be looked up (no internet or private repo) and offer to run the update anyway.

## Step 2 - Update

The user asked to update, so run it without another question:

```bash
node "$U" update --tools both
```

It refreshes the plugin catalog, then updates each install: every Claude Code project that has the plugin and the user-wide install, and the Copilot CLI install. `rows[]` gives `tool`, `scope`, `project`, `before`, `after`, `status` (`updated`, `already the latest`, `skipped`, `failed`, `plugin not installed`, `not on this computer`) and `message`.

Report each row as "Claude Code, project my-app: 0.8.0 -> 0.9.0, updated". For `failed`, quote `message` and suggest the matching fix from the table below. Never retry with `--force`, `sudo` or a reinstall without asking.

## Step 3 - Restart

When `restart` is true, tell the user exactly what to type, from `next`:

- Claude Code: `/reload-plugins`, or `/exit` and start `claude` again.
- Copilot CLI: `/exit`, then start `copilot` again.

The running session still uses the old version until then. Stop here and say: "After the restart, ask me to refresh this project (or type `/ai-kittle:update refresh`) to bring its guard files up to date."

## Step 4 - Refresh a project

Only in a project the agent-scaffold skill set up (it has `.claude/hooks/guard.js`). Preview first, from the project folder:

```bash
node "$U" refresh . --dry-run
```

- `status: restart needed`: this session still runs the old copy. Repeat the Step 3 instructions and stop.
- `status: not scaffolded`: nothing to refresh; offer the agent-scaffold skill instead.
- Otherwise list `actions[]` in plain words: `updated` (replaced with the new version), `merged` (new rules or hook wiring added to a settings file, the user's own entries kept), `written` (was missing), `overwritten` (a copy of a rule or skill renewed from `.claude/`), `generated` (the user changed this file, so the new version is saved beside it as `.generated` for them to compare), `unchanged`.

Ask once: "Update these files?" On yes:

```bash
node "$U" refresh .
```

It covers every AI tool the project was set up for (`tools`). Then give every `next` step in plain words. Do not leave out the Codex one: until the user approves the changed hooks with `/hooks`, Codex runs without the guard.

## When something fails

| Message contains | Plain-English fix |
| --- | --- |
| `not recognized`, `command not found`, `ENOENT` | The tool is not installed or the terminal was opened before it was. Close and reopen the terminal. |
| `already registered` | Not a problem: the catalog is already added. The update still ran. |
| `not found in marketplace`, `Marketplace ... not found` | The catalog was removed. Add it again with the install command in the README, "Quick start". |
| `EACCES`, `permission denied` | Close every `claude` and `copilot` window, then run the update again. |
| network, `ETIMEDOUT`, `ENOTFOUND` | No internet connection. Try again when online. |
| `project folder no longer exists` | That project was moved or deleted; nothing to do. |

## Rules

- Update only this plugin. Never update, remove or reinstall other plugins or the CLIs themselves; for other plugins, use the `update-plugins` skill.
- Never edit files in a project before the user says yes to the refresh preview.
- Do not commit or push.
