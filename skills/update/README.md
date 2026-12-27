# update

**In one sentence:** it updates the ai-kittle plugin in Claude Code and Copilot CLI, then updates the safety guard in your project.

Want to update your *other* plugins? Use [update-plugins](../update-plugins/README.md).

## Why there are two steps

- **The plugin** is on your computer. It does not update itself.
- **The guard** is copied into each project. Updating the plugin does not change those copies, so you refresh each project once.

## How to update

1. Type `/ai-kittle:update`. It updates every copy on this computer and shows the old and new version.
2. Restart: `/reload-plugins` in Claude Code, or `/exit` and `copilot` again.
3. In each project you set up, type `/ai-kittle:update refresh`. It lists the files that would change and waits for your yes.
4. Commit the changed files so your team gets them. **Using Codex?** Type `/hooks` there and approve the changed hooks. Until then the guard is off in Codex.

| You want to | Type | Or ask |
| --- | --- | --- |
| Update the plugin | `/ai-kittle:update` | "Update the ai-kittle plugin." |
| Update one tool only | `/ai-kittle:update claude` or `copilot` | "Update it in Copilot." |
| See versions, change nothing | `/ai-kittle:update check` | "Is my plugin up to date?" |
| Update the guard in this project | `/ai-kittle:update refresh` | "Refresh the guard in this project." |
| Check your computer | `/ai-kittle:update doctor` | "What do I need to install?" |

## Example

```text
You:    /ai-kittle:update
AI:     Claude Code, project my-app: 0.8.0 -> 0.9.0, updated
        Copilot CLI: 0.8.0 -> 0.9.0, updated
        Restart: type /reload-plugins (Claude Code) or /exit and start copilot again.
You:    (restart) /ai-kittle:update refresh
AI:     These files would change: .claude/hooks/guard.js (new version),
        .claude/settings.json (new rules added, yours kept). Update them?
You:    yes
AI:     Done. Commit the changes so your team gets them.
```

## What a refresh changes

- The guard scripts, the guard rules in `.claude/settings.json`, and the hook files and copies of every AI tool the project is set up for.
- The decision log `docs/adr/decisions.md` is added when it is missing. An existing one is not touched.
- Your own rules stay. If you changed a guard script yourself, it is kept, and the new one is saved beside it as `.generated`.
- It never commits or pushes.

**Refresh older projects.** In a project with `"type": "module"` in `package.json` (every new Vite app), older guards crash and block nothing. A refresh with a version that has the fix adds `.claude/hooks/package.json`, which solves it. To check, look for that file or run `/ai-kittle:verify-setup scaffold`.

## What the computer check covers

`/ai-kittle:update doctor` works on Windows, Mac, Linux and WSL, and changes nothing. It checks:

- Node.js 18 or newer, npm, git, and your git name and email
- the AI tools you have, and whether Codex on Windows is new enough for the guard
- on Windows: Git Bash and the PowerShell script policy
- GitHub CLI (optional) and access to GitHub

## Doing it by hand

Copies older than 0.9.0 have no `update` skill. Run these once, then restart.

```bash
# Claude Code, inside each project that has the plugin
claude plugin marketplace update ai-kittle
claude plugin update ai-kittle@ai-kittle --scope project

# Copilot CLI
copilot plugin marketplace update ai-kittle
copilot plugin update ai-kittle@ai-kittle
```
