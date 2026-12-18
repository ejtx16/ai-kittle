<h1 align="center"><img src="docs/images/banner.svg" alt="ai-kittle" width="720"></h1>

A plugin for AI coding assistants (Claude Code and GitHub Copilot) that carries four skills:

| Skill | What it does |
| --- | --- |
| `agent-scaffold` | Point it at any repo and it sets up everything the AI needs to work there safely: project docs for the AI to read, a safety guard, and a couple of helpers. Frontend and backend guides copy your existing code structure; a brand-new project gets starter guides instead (`frontend-design` from Anthropic, `backend-design` for general best practices) |
| `code-quality` | Runs the repo's own lint, format, typecheck, test and build commands, reviews the changes against a checklist, fixes what is safe to fix and reports the rest. Works in any repo with no setup |
| `agent-tools` | Installs and checks three helpers for the AI, with plain-English explanations: Playwright CLI (lets it use a real browser), Context7 CLI (lets it read current library docs) and Caveman (makes its answers short) |
| `update` | Updates this plugin in Claude Code and Copilot CLI with one command, tells you what changed, then brings the safety guard in your project up to the new version |

**Why it exists:** to teach the basics (`CLAUDE.md`, `AGENTS.md`, rules, hooks, sub-agents, skills, plugins) with small working examples, and to give any team a starter template to make its own. [Read the goal](docs/goal.md).

**Not a developer?** [Read the plain-English overview](https://claude.ai/code/artifact/40264c5b-bd89-4685-bc5c-1903c4e1b815) - what this sets up and what it stops the AI from doing, no jargon.

**New to this?** A quick glossary:
- **Plugin** - a package you install once that adds new abilities to your AI tool.
- **Skill** - a task the AI can run, written as instructions it follows step by step. Every skill is also a command you can type, such as `/ai-kittle:update`. In your project, Claude Code reads skills from `.claude/skills/` and Copilot from `.github/skills/`; the scaffold writes both.
- **Hook** - a script that runs automatically before/after the AI does something, so you can block or log risky actions.
- **Sub-agent** - a specialized assistant for one job (here, fixing git conflicts) that the main AI can call in.
- **AGENTS.md / CLAUDE.md** - plain-English project notes the AI reads before it touches your code.
- **Instructions / rules** - smaller notes on one topic each (your tech stack, design patterns, business requirements). Claude Code reads them from `.claude/rules/`; Copilot reads the same content from `.github/instructions/`.

## Install (5 minutes)

Follow the steps in order. Copy each command, paste it into your terminal, press Enter.

> **Terminal?** On Windows open **PowerShell** (Start menu, type "PowerShell"). On Mac open **Terminal** (Spotlight, type "Terminal").

### Step 1 - Check you have Node.js and git

```bash
node -v
git --version
```

You should see a version number for each, and Node must be **18 or higher** (for example `v22.11.0`).

Got an error like "not recognized" or "command not found"? Install the missing one, then close and reopen the terminal:
- Node.js: <https://nodejs.org> (pick the **LTS** button)
- git: <https://git-scm.com/downloads>

### Step 2 - Install your AI tool (skip if you already have it)

Pick the one you use. You can use both.

| Tool | Install command | You also need |
| --- | --- | --- |
| Claude Code | `npm install -g @anthropic-ai/claude-code` | A Claude account (Pro, Max, Team or API) |
| GitHub Copilot CLI | `npm install -g @github/copilot` | A GitHub account with Copilot |

Then type `claude` or `copilot` and follow the sign-in steps on screen. Type `/exit` when done.

### Step 3 - Install the ai-kittle plugin

**For Claude Code**, install it for one project. Go into the project folder first, then run the install:

```bash
cd path/to/your-project
claude plugin install ai-kittle --marketplace ejtx16/ai-kittle --scope project
```

- The plugin is switched on in this project only. Other folders on your computer are not affected.
- It saves the choice in `.claude/settings.json` inside the project. Commit that file so the project remembers the choice; each teammate runs the same command once on their own computer.
- Want it in every project instead? Run the same command without `--scope project`.

**For Copilot CLI**, two commands, one after the other:

```bash
copilot plugin marketplace add ejtx16/ai-kittle
copilot plugin install ai-kittle@ai-kittle
```

Copilot CLI has no per-project install: the plugin is available in every folder for your user account.

### Step 4 - Check it worked

```bash
claude plugin list
copilot plugin list
```

Run the one for your tool, from inside your project folder. You should see **ai-kittle** in the list. For Claude Code it shows `Scope: project` and `enabled`; in any other folder it shows as disabled, which is expected.

### Step 4b - Check your computer

Start your tool inside the project (`claude` or `copilot`) and type `/ai-kittle:update doctor` (in Copilot you can also ask "Check my computer for the ai-kittle plugin."). It checks everything the plugin needs and tells you how to fix what is missing, with the exact steps for your system (Windows, Mac, Linux or WSL):

| It checks | Why |
| --- | --- |
| Node.js 18 or newer, and `node` reachable from the terminal | The plugin and the safety guard run on it |
| npm | Installs Claude Code, Copilot CLI and the helpers |
| git, plus your git name and email | Projects and the guard use git; without a name and email git refuses to commit |
| Claude Code and Copilot CLI | You need at least one |
| Git Bash (Windows, for Claude Code) | Claude Code on Windows runs its commands through it |
| PowerShell script policy (Windows) | A strict policy stops PowerShell from starting `claude` and `copilot` |
| GitHub CLI `gh` (optional) and internet access to GitHub | Pull request checks, and downloading plugin updates |

It changes nothing on your computer. The setup and update commands run the same check first and stop with a clear message if something required is missing.

### Step 5 - Try it

1. In the terminal, stay in (or go to) the project you installed it for: `cd path/to/your-project`
2. Start your tool: `claude` or `copilot`
3. Type: *"Set up Claude and Copilot for this repo, dry run first."*

It shows the files it would create without changing anything. Say "go ahead" when you are happy.

### Stuck?

| Problem | Fix |
| --- | --- |
| `claude` or `copilot` "is not recognized" / "command not found" | Close and reopen the terminal. Still failing? Redo Step 2. |
| `npm` "is not recognized" | Node.js is missing. Redo Step 1. |
| `Marketplace "ai-kittle" already registered` | Not a problem: that step was already done on this computer. Skip it and run `copilot plugin install ai-kittle@ai-kittle`, or see "Updating later" if the plugin is already installed. |
| Claude Code shows ai-kittle as "disabled", or the `/ai-kittle:` commands are missing | You are outside the project you installed it for. `cd` into that project, or run the Step 3 command again inside the new project. |
| Plugin not in the list | Run the Step 3 commands again and read the last message they print. |
| Permission error on Mac/Linux during `npm install -g` | Run the same command with `sudo` in front, or install Node with nvm: <https://github.com/nvm-sh/nvm> |
| Not sure what is missing on your computer | Type `/ai-kittle:update doctor`. It lists what is missing and how to install it on your system. |
| `running scripts is disabled on this system` (Windows PowerShell) | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` in PowerShell, then reopen it. |
| It does not react to your request | Restart the tool inside your project folder, then type the command instead: `/ai-kittle:agent-scaffold both`. |

### Updating later

A plugin does not update itself: your computer keeps the old copy until you update it. The `update` skill does it for both tools at once.

1. Start your tool inside your project and type `/ai-kittle:update` (or just ask "Update the ai-kittle plugin."). It shows the version you have and the newest one, updates Claude Code and Copilot CLI, and tells you what changed.
2. Restart the tool when it asks: `/reload-plugins` in Claude Code, or `/exit` and start `copilot` again.
3. Type `/ai-kittle:update refresh` in each project you set up with `agent-scaffold`. It lists the files it would change (the new safety guard, new rules in `.claude/settings.json`) and waits for your yes. Your own rules are kept.
4. Commit the changed `.claude/` and `.github/` files so your teammates get them.

Only want to know if you are up to date? Type `/ai-kittle:update check`; it changes nothing.

**First time only:** a copy older than 0.9.0 has no `update` skill yet. Update it once by hand, then use `/ai-kittle:update` from then on.

Claude Code (run inside the project):

```bash
claude plugin marketplace update ai-kittle
claude plugin update ai-kittle@ai-kittle --scope project
```

Copilot CLI:

```bash
copilot plugin marketplace update ai-kittle
copilot plugin update ai-kittle@ai-kittle
```

## Use

More ways to start each skill, with all options: [agent-scaffold](skills/agent-scaffold/README.md), [code-quality](skills/code-quality/README.md), [agent-tools](skills/agent-tools/README.md) and [update](skills/update/README.md).

| You want to | Type (Claude Code or Copilot CLI) | Or just ask |
| --- | --- | --- |
| Set up a project for AI (preview first) | `/ai-kittle:agent-scaffold both --dry-run` | "Scaffold the agent config for this repo, dry run first." |
| Set it up for real | `/ai-kittle:agent-scaffold both` | "Scaffold the agent config for this repo." |
| Set it up in a few seconds (draft notes) | `/ai-kittle:agent-scaffold both --fast` | "Scaffold the agent config for this repo, fast mode." |
| Check your code before a commit | `/ai-kittle:code-quality` | "Run a code quality check on my changes." |
| Install the browser, docs and short-answer helpers | `/ai-kittle:agent-tools all` | "Set up Playwright CLI, Context7 and Caveman." |
| Check your computer has what the plugin needs | `/ai-kittle:update doctor` | "Check my computer for the ai-kittle plugin." |
| Update the plugin in both tools | `/ai-kittle:update` | "Update the ai-kittle plugin." |
| Bring a project's safety guard up to date (after the update and a restart) | `/ai-kittle:update refresh` | "Refresh the guard in this project." |

`--fast` sets up the safety guard and writes draft notes without reading your code. Run it again without `--fast` later and the AI completes the notes. A brand-new project uses this mode automatically.

## What gets blocked

| It stops... | Because it's... |
| --- | --- |
| Reading, printing or overwriting your `.env` files, keys and passwords; printing secret environment variables; writing a real API key, token or database password into a file | Secrets that should never touch source code or chat history |
| `git push --force`, `git reset --hard`, `git clean -f`, throwing away all your changes, `git branch -D`, deleting git history | Hard to undo and risks losing your or your teammates' work |
| Wiping folders (`rm -rf src`), deleting important files (`package.json`, configs, `.git`), dropping databases | Destructive and irreversible |

Less severe actions (deleting a single file, undoing changes in one file, `git rm`) just ask you to confirm first.

It does **not** get in the way of normal work or setting up a new project: installing packages (`npm install`, `pnpm add`), project generators, `git init` / `commit` / `push`, creating and editing files, writing a `.env.example`, creating a `.env` from it with sample values, and clearing build output (`rm -rf node_modules dist`) all run without a prompt.

The AI can still edit its own settings and hook files (`.claude/settings.json`, `.claude/hooks/`, `.github/hooks/`), so you can ask it to change the rules. After a plugin update, `/ai-kittle:update refresh` brings an existing project's guard up to the new version.

This is a safety net, not a lock: it catches the common cases, not every possible trick. Always start `claude` or `copilot` from your project's main folder so the guard can find its files.

## Rebrand it (white label)

Want the plugin under your own name, in your own repository? One command renames it everywhere (manifests, commands, README, licence holder):

```bash
node scripts/rebrand.js --name acme-kit --owner "Acme Corp" --repo acme/acme-kit --copyright "Acme Corp" --overview none
```

| Option | What it sets |
| --- | --- |
| `--name` | Plugin and marketplace name. Commands become `/acme-kit:agent-scaffold`; the install id becomes `acme-kit@acme-kit`. Lowercase letters, digits and hyphens only |
| `--owner` | Author / owner shown in the plugin manifests |
| `--repo` | Where people install from: `owner/repo` on GitHub, or a full git URL for another host |
| `--copyright` | Copyright holder in `LICENSE` |
| `--overview` | Link to your own plain-English overview page, or `none` to remove the link |
| `--dry-run` | Lists the files that would change, writes nothing |

Leave an option out to keep its current value. The current values are stored in `brand.json`, so you can run the command again later. Afterwards run `node skills/agent-scaffold/scripts/verify.js --self`, then commit and push to your repository.

## For plugin developers

- Load your local copy without installing: clone the repo, then `claude --plugin-dir .` or `copilot --plugin-dir .`.
- VS Code and the GitHub Copilot app: add this repo as a plugin marketplace under **Customize**, then install `ai-kittle`. The package follows the Agent Plugins 1.0 layout (`plugin.json`, `skills/`, `com.github.copilot/`, `.github/plugin/marketplace.json`).
- How the plugin is packaged for each tool: [docs/plugin-packaging.md](docs/plugin-packaging.md).
