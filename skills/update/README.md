# update

**In one sentence:** it updates the ai-kittle plugin in Claude Code and GitHub Copilot CLI for you, then brings the safety guard in your project up to date.

## Why you need it

A plugin does not update itself. When a new version comes out (for example a stronger safety guard), your computer keeps the old copy until you update it. Doing that by hand means several commands per tool, and one more per project for Claude Code. This skill does all of it and tells you, in plain words, what changed.

## What it does for you

1. **Checks your computer** for what the plugin needs (Node.js, npm, git, Claude Code or Copilot CLI, and on Windows Git Bash and the PowerShell script policy) and tells you how to fix anything missing, with steps for Windows, Mac, Linux or WSL.
2. **Checks** which tools you have (Claude Code, Copilot CLI or both), where the plugin is installed, which version you have and which is the newest.
3. **Updates** every install: each Claude Code project that has the plugin, and Copilot CLI.
4. **Tells you to restart** the tool, because a running session keeps the old version.
5. **Refreshes your project** after the restart: copies the new guard hooks into the project and adds new safety rules to `.claude/settings.json`. It shows you the list of files first and waits for your yes. Rules you added yourself are kept, and a hook file you changed yourself is never replaced: the new version is saved next to it as `.generated` so you can compare.

It only touches this plugin. It never updates or removes other plugins, and it never commits or pushes.

## How to start it

### Option 1: just ask (works in Claude Code and Copilot CLI)

- "Update the ai-kittle plugin."
- "Is my plugin up to date?"
- "Refresh the guard in this project." (after an update and a restart)

### Option 2: type the command

| You want to | Type |
| --- | --- |
| Check your computer has everything the plugin needs | `/ai-kittle:update doctor` |
| Check versions, change nothing | `/ai-kittle:update check` |
| Update Claude Code and Copilot CLI | `/ai-kittle:update` |
| Update one tool only | `/ai-kittle:update claude` or `/ai-kittle:update copilot` |
| After the restart: refresh this project | `/ai-kittle:update refresh` |

## A typical run

```text
You:    /ai-kittle:update
AI:     Claude Code, project my-app: 0.8.0 -> 0.9.0, updated
        Copilot CLI: 0.8.0 -> 0.9.0, updated
        Restart: type /reload-plugins (Claude Code) or /exit and start copilot again.
You:    (restart) /ai-kittle:update refresh
AI:     These files would change: .claude/hooks/guard.js (new version),
        .claude/settings.json (new rules added, yours kept). Update them?
You:    yes
AI:     Done. Commit the .claude/ and .github/ changes so your team gets them.
```

## Doing it by hand

The skill runs these for you. If you prefer to type them yourself:

```bash
# Claude Code, inside each project that has the plugin
claude plugin marketplace update ai-kittle
claude plugin update ai-kittle@ai-kittle --scope project

# Copilot CLI
copilot plugin marketplace update ai-kittle
copilot plugin update ai-kittle@ai-kittle
```
