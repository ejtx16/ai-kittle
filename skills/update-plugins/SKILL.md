---
name: update-plugins
description: Update every plugin installed in the user's AI coding tools (Claude Code, GitHub Copilot CLI and OpenAI Codex CLI, with steps for Cursor CLI and Antigravity CLI) and the helper commands Playwright CLI and Context7 CLI, then report old and new versions. Use when the user asks to update, upgrade or check the versions of their plugins in general ("update all my plugins", "are my plugins up to date"), of a named plugin other than ai-kittle, or of playwright-cli, ctx7 or Caveman. For the ai-kittle plugin alone, its guard hooks or a computer check, use the update skill instead.
---

# update-plugins

Update the user's installed plugins and helper commands, and show what changed. The user may be new to terminals: use plain words, show versions as "1.4.0 -> 1.5.0", and never show raw JSON.

## Setup

- `P="<SKILL_DIR>/scripts/update-plugins.js"`, where `SKILL_DIR` is the directory containing this SKILL.md.
- Arguments: any of `claude`, `copilot`, `codex`, `cursor`, `agy`, `helpers` limit the tools (default: all). Other words are plugin names. `check` only reports.
- The script takes `--tools claude,copilot,codex,helpers` and `--only <name>,<name>`. `cursor` and `agy` are done by hand, see below.

## Step 1 - Check

```bash
node "$P" check
```

`tools[]` has `tool`, `present`, `error` and `items[]`: `name`, `scope`, `project`, `version`, `enabled`, `latest` (helpers only) and `skip` (why it will be left alone). `notFound` lists names from `--only` that are not installed.

Show a table: tool, name, where it is installed (all projects, or the project folder name), version, and a note for `skip` or "turned off". Say that Claude Code, Copilot and Codex do not tell the newest version beforehand; the update finds out. For Codex, each row is a marketplace: Codex updates a marketplace and its plugins together.

With `check`, or when nothing can be updated, stop here.

## Step 2 - Confirm

An update downloads new code from each plugin's author, and that code can run on this computer. Say this in one sentence. If the user already said which plugins to update, or said "all", go on. Otherwise ask once which ones they want.

## Step 3 - Update

```bash
node "$P" update --tools claude,copilot --only sentry,mongodb
```

Leave out `--tools` or `--only` to cover everything. It can take a few minutes. Each of `rows[]` has `before`, `after`, `message` and `status`:

| `status` | Say |
| --- | --- |
| `updated` | "sentry: 1.4.0 -> 1.5.0". Some plugins use a code instead of a number; show its first 7 characters |
| `already the latest` | already the latest |
| `refreshed` | Codex marketplace refreshed; quote `message` |
| `skipped` | left alone, with the reason in `message` |
| `failed` | quote `message` and give the matching fix below |
| `unknown` | the update ran, but the version could not be read back |

Then give the `next` steps: a running session keeps the old version until it restarts. If `ai-kittle` was updated, add that `/ai-kittle:update refresh` brings a project's guard files up to date after the restart.

## Cursor CLI and Antigravity CLI

The script does not cover these two. Run the commands only when the tool is on this computer and the user wants it updated.

- **Cursor CLI:** `agent plugin marketplace list`, then `agent plugin marketplace update <name>` for each one. It refreshes the list of plugins; to see and manage the installed ones, the user types `/plugin` inside `agent`.
- **Antigravity CLI:** `agy plugin list`, then `agy plugin install <plugin>@<marketplace>` for each one. Installing again replaces the old copy.

## Caveman and agent skills

- Caveman in Claude Code is a normal plugin, so Step 3 covers it. In Copilot, Cursor, Codex and Antigravity CLI its own installer put it there: run the matching "Install" command again from `<SKILL_DIR>/../agent-tools/references/caveman.md`, after telling the user it downloads and runs code.
- When `playwright-cli` was updated and this project has its skill, run the command for that folder: `playwright-cli install --skills` for `.claude/skills/playwright-cli/`, `playwright-cli install --skills=agents` for `.agents/skills/playwright-cli/`.

## When something fails

| Message contains | Fix |
| --- | --- |
| `catalog refresh failed` | The marketplace could not be reached or was removed. Check the internet connection, then update again. |
| `shown command`, `confirm` | This plugin runs a command of its own to install. Show the user the `claude plugin update <name>` command to run in their own terminal, where they can read and accept it. |
| `EACCES`, `EPERM`, `permission denied` | Close other `claude`, `copilot` and `codex` windows, then try again. For a helper on macOS or Linux, npm's global folder may belong to another user: report it, do not work around it. |
| `ENOTFOUND`, `ETIMEDOUT`, `timed out` | No or slow internet connection. Try again later. |

## Rules

- Update only what is installed. Never install a new plugin, remove one, or turn one on or off.
- Never add `--yes`, `--accept-command`, `--force` or `sudo` to get past a prompt or an error.
- Do not update the AI tools themselves (`claude`, `copilot`, `codex`, `agent`, `agy`) unless the user asks.
- Do not commit or push. Mention changed project files, such as `.claude/settings.json` or `.claude/skills/playwright-cli/`, that the user may want to commit.
