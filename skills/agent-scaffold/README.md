# agent-scaffold

**In one sentence:** it gets a project ready for AI coding tools, so the AI understands your code and is stopped from doing dangerous things in it.

New to the terminal? Follow [Getting started](../../docs/getting-started.md) first.

## What you get

- **Project notes.** `AGENTS.md`, `CLAUDE.md` and short rule files tell the AI what the project is, which tools it uses and which rules to follow.
- **A safety guard.** It blocks reading secrets, force pushes and wiping folders. It asks before deleting a file. Normal work runs as usual. [Full list](references/guard-rules.md).
- **A decision log.** `docs/adr/decisions.md` holds one short bullet for every architectural decision. The AI adds to it as the app grows. [How it works](#the-decision-log).
- **Helpers.** A code-checking skill, a helper for git conflicts, and a frontend or backend guide that matches your project:
  - **The project has code:** the guide copies how *your* code is organised.
  - **The project is new:** you get a starter guide, `frontend-design` (from Anthropic) or `backend-design`. Run the scaffold again later to replace the draft notes and get guides based on your own code.

## How to start it

Start `claude` or `copilot` in your project folder. Preview first, then run it:

```text
/ai-kittle:agent-scaffold both --dry-run
/ai-kittle:agent-scaffold both
```

Or ask in your own words:

- "Set up this repo for Cursor and Codex."
- "Protect .env from the AI."
- "How do I stop the AI from force-pushing?" (it explains, and writes nothing until you say yes)

| Type | Result |
| --- | --- |
| `both` | Claude Code and Copilot CLI (the default) |
| `claude`, `copilot`, `cursor`, `agy`, `codex` | Only that tool. List several with commas: `claude,codex` |
| `all` | All five tools |
| `--dry-run` | Shows the files it would create. Writes nothing |
| `--fast` | Sets up the guard and writes draft notes in seconds, without reading your code. Run it again without `--fast` to complete them. A new project uses this by itself |
| `--force` | Replaces existing files instead of saving `.generated` copies. Use with care |

**Need another tool later?** Run it with only that name: `/ai-kittle:agent-scaffold codex`. What you have stays.

## What each tool gets

| Tool | Guard switched on in | Rules | Skills |
| --- | --- | --- | --- |
| Claude Code | `.claude/settings.json` | `.claude/rules/` | `.claude/skills/` |
| Copilot CLI | `.github/hooks/agent-guard.json` | `.github/instructions/` | `.github/skills/` |
| Cursor CLI | `.cursor/hooks.json` | `.cursor/rules/` | `.agents/skills/` |
| Antigravity CLI | `.agents/hooks.json` | `.agents/rules/` | `.agents/skills/` |
| Codex CLI | `.codex/hooks.json` | `AGENTS.md` points to `.claude/rules/` | `.agents/skills/` |

All five read `AGENTS.md` (Claude Code through `CLAUDE.md`), get the git helper and run the same guard from `.claude/hooks/`.

**Why is there a `.claude/` folder if I only use Codex or Cursor?** It holds the originals: rules, skills and the guard script.

**Why is there an `.agents/` folder?** Many AI tools look for skills in `.agents/skills/`, so one copy serves several tools. The skill format (`SKILL.md`) is an [open standard](https://agentskills.io); the folder name is a shared habit, not part of the standard. Claude Code reads `.claude/skills/` instead.

**Edit the originals, not the copies.** Change the file under `.claude/`, then ask Claude Code or Copilot CLI to "re-run the agent-scaffold mirror step".

## The decision log

An ADR (architecture decision record) notes what was decided and why. Here each one is a single sentence:

```text
- 2026-12-27: Use PostgreSQL for app data because orders need transactions.
- 2027-01-14: Use server-side sessions instead of JWT because logins must be revocable.
```

- **No `docs/` folder yet?** It is created.
- **Already have `docs/`?** Everything in it stays as it is; only the ADR folder is added. If it already has one, such as `docs/adrs/` or `docs/decisions/`, the log goes in there.
- **An existing log is never replaced,** not even with `--force`.
- **The AI writes it because `AGENTS.md` and a reminder tell it to.** Nothing forces it, so if a decision is missing, say "log that decision".

## When it is done

1. **Restart the AI tool** in the project folder. Two tools need one more step:
   - **Codex CLI:** trust the folder, then type `/hooks` and approve the hooks. **Until you do, the guard is off and Codex does not tell you.** On Windows you also need Codex 0.141 or newer (`codex --version`).
   - **Cursor CLI:** trust the workspace when it asks.
2. **Test the guard.** Ask *"read the .env file"*. It should be refused.
3. **Compare `.generated` files.** You get one when a file already existed. Copy over the parts you want.
4. **Commit the new files** so your team gets the same setup.

## For experienced developers

- **How the guard runs.** Each tool calls `node .claude/hooks/guard.js` before a tool call. It reads the call as JSON and answers allow, ask or deny in that tool's format. It has no dependencies.
- **It fails open.** If the script crashes or `node` is not on PATH, most tools carry on without it. `.claude/hooks/package.json` prevents one such crash, in projects with `"type": "module"`, so keep it.
- **Layers.** Claude Code also gets deny and ask rules in `.claude/settings.json`. In the other tools the hook is the only layer.
- **Ask becomes block** where a tool cannot show a question from a hook: always in Codex, and for file changes in Cursor.
- **Existing files.** Your own entries in settings and hook files are kept and merged. Other existing files are never overwritten without `--force`.
- **Subfolders.** Everything is written to the current folder, also inside a bigger repository. Start the AI tool from that same folder.
- **What was tested.** The guard blocked real calls in Codex 0.180 on Windows. Cursor and Antigravity were tested with sample calls and their own programs' checks, not in a signed-in session, so do test 2 above there.

## Keeping it up to date

After a plugin update, type `/ai-kittle:update refresh` in this project. See the [update skill](../update/README.md).
