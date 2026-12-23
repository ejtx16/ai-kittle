# update-plugins

**In one sentence:** it updates the plugins in your AI coding tools, plus the Playwright and Context7 helpers, and shows what changed.

Only want to update `ai-kittle` and the guard in your project? Use [update](../update/README.md).

## How to start it

| You want to | Type | Or ask |
| --- | --- | --- |
| See what is installed, change nothing | `/ai-kittle:update-plugins check` | "Which plugins do I have?" |
| Update everything | `/ai-kittle:update-plugins all` | "Update all my plugins." |
| Update one tool | `/ai-kittle:update-plugins copilot` | "Update my Copilot plugins." |
| Update one plugin | `/ai-kittle:update-plugins sentry` | "Update the sentry plugin." |

Restart your AI tool afterwards. Until then it uses the old versions.

## What it covers

| Tool | How |
| --- | --- |
| Claude Code, Copilot CLI | Each plugin, one by one |
| Codex CLI | Each marketplace (a list of plugins) together with its plugins |
| Playwright CLI, Context7 CLI | With npm, if installed for the whole computer |
| Cursor CLI, Antigravity CLI | The AI follows written steps, because these work differently |

Plugins synced from claude.ai or managed by your company are left alone.

## Good to know

- **An update is new code from the plugin's author.** Keep only plugins you trust. If you did not say what to update, it asks first.
- It only updates. It never installs, removes or switches plugins on or off, and never commits or pushes.
- `check` shows the newest version only for the two helpers. Claude Code, Copilot CLI and Codex do not tell it before the update.
