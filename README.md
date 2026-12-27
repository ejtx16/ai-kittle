<h1 align="center"><img src="docs/images/banner.svg" alt="ai-kittle" width="720"></h1>

**Ai-kittle gets a project ready for AI coding tools.** It writes the notes the AI needs to understand your code, and adds a safety guard that stops the AI from leaking secrets or destroying work.

You install it in **Claude Code** or **GitHub Copilot CLI**. From there it can set up a project for five tools: Claude Code, Copilot CLI, Cursor CLI, Antigravity CLI and Codex CLI.

| Start here if you... | Read |
| --- | --- |
| Have never used an AI coding tool | [Getting started](docs/getting-started.md): every step, with fixes for common problems |
| Use Claude Code or Copilot CLI already | [Quick start](#quick-start) below |
| Want to know what it does before you trust it | [How it works](#how-it-works) and [What the guard blocks](#what-the-guard-blocks) |
| Do not write code | [The plain-English overview](https://claude.ai/code/artifact/40264c5b-bd89-4685-bc5c-1903c4e1b815) |

## Glossary

**New to this?** These are the words used on this page:

- **Plugin** - a package you install once that adds new abilities to your AI tool.
- **Skill** - a task the AI can run, written as instructions it follows step by step. Every skill is also a command you can type, such as `/ai-kittle:update`. In your project, Claude Code reads skills from `.claude/skills/`, Copilot from `.github/skills/`, and Cursor, Antigravity and Codex from `.agents/skills/`; the scaffold writes the ones you need.
- **Hook** - a script that runs automatically before or after the AI does something, so you can block or log risky actions. The safety guard is a hook.
- **Sub-agent** - a specialized assistant for one job (here, fixing git conflicts) that the main AI can call in.
- **AGENTS.md / CLAUDE.md** - plain-English project notes the AI reads before it touches your code.
- **Instructions / rules** - smaller notes on one topic each (your tech stack, design patterns, business requirements). Claude Code reads them from `.claude/rules/`; the scaffold copies the same content to where the other tools look.

## Quick start

You need Node.js 18 or newer, git, and Claude Code or Copilot CLI.

**1. Install the plugin.** Use the commands for your tool.

Claude Code, inside your project folder:

```bash
claude plugin install ai-kittle --marketplace ejtx16/ai-kittle --scope project
```

Copilot CLI, from any folder:

```bash
copilot plugin marketplace add ejtx16/ai-kittle
copilot plugin install ai-kittle@ai-kittle
```

**2. Start your tool in the project** (`claude` or `copilot`) and preview the setup. Nothing is written yet:

```text
/ai-kittle:agent-scaffold both --dry-run
```

**3. Run it for real,** then restart the tool so the guard switches on:

```text
/ai-kittle:agent-scaffold both
```

`both` means Claude Code and Copilot CLI. Use `all` for all five tools, or name them: `cursor,codex`.

> **Cursor and Codex need one more step.** Cursor: trust the workspace when it asks. Codex: trust the folder, then type `/hooks` and approve the hooks. Until you do, **the guard is off in Codex, and Codex does not tell you**.

## The skills

A skill is a task the AI can run for you. Type the command, or ask in your own words.

| Skill | What it does | Type | Or ask |
| --- | --- | --- | --- |
| [agent-scaffold](skills/agent-scaffold/README.md) | Sets up a project: notes, rules, guard and helpers | `/ai-kittle:agent-scaffold both` | "Set up this repo for Claude and Copilot." |
| [code-quality](skills/code-quality/README.md) | Runs your project's own checks, reviews your changes and fixes the simple problems | `/ai-kittle:code-quality` | "Is this ready to commit?" |
| [agent-tools](skills/agent-tools/README.md) | Installs three helpers: a real browser, current library docs and short answers | `/ai-kittle:agent-tools all` | "Let the AI use a browser." |
| [update](skills/update/README.md) | Updates this plugin, and the guard in your project | `/ai-kittle:update` | "Update the ai-kittle plugin." |
| [update-plugins](skills/update-plugins/README.md) | Updates your other plugins and helpers | `/ai-kittle:update-plugins all` | "Update all my plugins." |
| [verify-setup](skills/verify-setup/README.md) | Tests that everything really works | `/ai-kittle:verify-setup` | "Is my setup working?" |

## How it works

`agent-scaffold` writes normal files into your project. You can read them, change them and commit them.

| What | Where | Why |
| --- | --- | --- |
| Project notes | `AGENTS.md`, plus `CLAUDE.md` for Claude Code | The AI reads them before it touches your code |
| Rules | `.claude/rules/` | Your tech stack, code patterns and business requirements |
| Skills | `.claude/skills/` | How to write and check code the way this project does |
| Guard | `.claude/hooks/guard.js` | Checks each action before it runs: allow, ask or block |
| Decision log | `docs/adr/decisions.md` | One sentence for every architectural decision, added as the app grows. An existing `docs/` folder is kept |
| Git helper | `git-reconciler` | A sub-agent that fixes merge conflicts |

- **One source, many copies.** You edit the files under `.claude/`. The other tools get copies in the folders they read, and all of them run the same guard script. [See what each tool gets](skills/agent-scaffold/README.md#what-each-tool-gets).
- **Your files are safe.** If a file already exists, the new one is saved beside it as `name.generated.ext`. The exceptions are settings and hook files: your entries stay, and the guard is added to them.
- **It reads your code first.** The notes and skills describe your real code. `--fast` skips that and writes drafts in a few seconds.

## What the guard blocks

| Answer | Examples |
| --- | --- |
| **Blocked** | Reading or overwriting `.env` files, keys and passwords. Writing a real API key into a file. `git push --force`, `git reset --hard`, `git clean -f`, `git branch -D`. `rm -rf src`, deleting `package.json`, dropping a database |
| **Asks you first** | Deleting one file, undoing the changes in one file, `git rm` |
| **Runs as normal** | `npm install`, project generators, `git commit`, `git push`, creating and editing files, writing `.env.example`, deleting `node_modules` or `dist` |

Codex cannot show a question, so it blocks the "asks you first" actions too. Cursor does the same for file deletes outside the terminal. The full list is in [guard-rules.md](skills/agent-scaffold/references/guard-rules.md).

**The guard is a safety net, not a lock.** It catches common mistakes, not every trick. If the guard script cannot run, for example because Node.js is missing, most tools carry on without it. So:

- Start your AI tool from the project's main folder.
- Turn on branch protection on GitHub, and keep production secrets out of the project folder.
- Run `/ai-kittle:verify-setup` when you want proof that it works.

## Updating

Plugins do not update themselves.

1. Type `/ai-kittle:update`. It updates the plugin in Claude Code and Copilot CLI.
2. Restart: `/reload-plugins` in Claude Code, or `/exit` and `copilot` again.
3. In each project you set up, type `/ai-kittle:update refresh`. It shows what would change and waits for your yes.
4. Commit the changed files. In Codex, type `/hooks` and approve the hooks again if they changed.

Your copy is older than 0.9.0 and has no `update` skill? [Update it by hand once](skills/update/README.md#doing-it-by-hand).

## Use your own name (white label)

One command renames the plugin everywhere: manifests, commands, docs and licence holder.

```bash
node scripts/rebrand.js --name acme-kit --owner "Acme Corp" --repo acme/acme-kit --copyright "Acme Corp" --overview none --dry-run
```

`--dry-run` only lists the files. Remove it to make the change.

| Option | What it sets |
| --- | --- |
| `--name` | Plugin name and command prefix, such as `/acme-kit:agent-scaffold`. Lowercase letters, digits and hyphens |
| `--owner` | Author shown in the plugin manifests |
| `--repo` | Where people install from: `owner/repo` on GitHub, or a full git URL |
| `--copyright` | Copyright holder in `LICENSE` |
| `--overview` | Link to your own overview page, or `none` to remove it |

An option you leave out keeps its value from `brand.json`. Afterwards run `node scripts/check.js`, then commit and push.

## Work on the plugin

```bash
claude --plugin-dir .                              # try your local copy (or: copilot --plugin-dir .)
node scripts/new-skill.js my-skill "What it does"  # start a new skill
node scripts/check.js                              # check everything, in about 20 seconds
```

- [How the plugin is packaged](docs/plugin-packaging.md): what each file does, how to release, how to add a skill or a tool.
- [Goal](docs/goal.md): why this exists and what it should stay.
- VS Code and the GitHub Copilot app: add this repository as a plugin marketplace under **Customize**, then install `ai-kittle`.
