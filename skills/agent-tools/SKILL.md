---
name: agent-tools
description: Install, set up and check three command-line helpers for Claude Code, GitHub Copilot CLI, Cursor CLI, Antigravity CLI (agy) and OpenAI Codex CLI - Playwright CLI (the agent drives a real browser), Context7 CLI (the agent reads up-to-date library docs) and Caveman (the agent answers in short, token-saving replies). Use whenever the user wants to install, set up, configure, check or remove playwright-cli, @playwright/cli, ctx7, Context7 or caveman, says "let the agent use a browser", "test my site in a browser", "give the agent current docs", "stop the AI guessing old APIs", "make the AI shorter", "save tokens", "set up my agent tools" - even if they only name one of the three or only ask how.
---

# agent-tools

Set up Playwright CLI, Context7 CLI and Caveman for Claude Code, Copilot CLI, Cursor CLI, Antigravity CLI (`agy`) or Codex CLI, check they work, and explain each step in plain words. Every command, path and flag comes from the reference file for that tool; never write one from memory.

| Tool | Reference | What it gives the agent |
| --- | --- | --- |
| Playwright CLI | `references/playwright-cli.md` | Opens, clicks and screenshots web pages from the terminal |
| Context7 CLI | `references/context7-cli.md` | Current docs and code examples for a library, by version |
| Caveman | `references/caveman.md` | Short replies that keep the technical detail |

`references/agents.md` covers the AI tools themselves: how to check, install and sign in to each, and which folders it reads.

## Setup

- `R="<SKILL_DIR>/references"`, where `SKILL_DIR` is the directory containing this SKILL.md.
- Arguments: any of `playwright`, `context7`, `caveman`, or `all` (default: ask). Then the AI tools, one or more of `claude`, `copilot`, `cursor`, `agy`, `codex`; `both` means `claude copilot`, `all-agents` means every one found on this computer (default: the tool you are running in). `--check` only reports what is installed and changes nothing. `--remove` uninstalls instead.
- Target = the current working directory. Project-level setup is the default; offer user-wide (global) setup only when the reference has it and the user asks.

## Questions only

If the user only asks what a tool is, how it works or how to install it, answer from its reference file, install nothing, then offer to run the setup (`--check` first).

## Step 1 - Check the machine

Run the plugin's computer check and record the result. A missing command is a result, not an error.

```bash
node "<SKILL_DIR>/../agent-scaffold/scripts/doctor.js" .
```

It reports Node.js, npm, git, the AI tools, the PowerShell script policy on Windows and access to GitHub, each with a `fix` written for this operating system. A `fail` or a `warn` on `npm` blocks the installs: show its `fix` and stop.

Node minimums (from the references): Playwright CLI 20, Context7 CLI 22.13, Caveman CLI 22.13 (the Caveman Claude Code plugin needs 18). Node too old for a picked tool: stop for that tool, show the `fix` of the `node` check, tell the user to reopen the terminal and run the skill again. Do not install or switch Node versions yourself.

## Step 2 - See what is already there

Run the "Check" commands for the picked AI tools from `references/agents.md`. One that is missing: offer its install in the plan, and leave it out if the user does not want it. Then run the "Check" commands from each picked tool's reference. Mark each tool `installed`, `partly set up` (for example the CLI is there but the agent skill is not) or `missing`. With `--check`, print the report below and stop.

## Step 3 - Show the plan and ask

List, per tool: the exact commands you will run, what each one writes (global npm package, project folder, user config file, `.gitignore` line) and whether it reaches the network. Mark anything that runs third-party code from the internet. Ask once for a yes before running anything. Install only what the user picked.

## Step 4 - Install

Follow the "Install" section of each reference, in this order: any missing AI tool the user said yes to (`references/agents.md`), Playwright CLI, Context7 CLI, Caveman. Run one command at a time and read its output before the next. Where several AI tools share a folder, the reference says so: run that command once.

- A command fails: show the first error line, look it up in the reference's "Stuck?" table, try the fix it gives once, and if it still fails record it and move on to the next tool.
- Never use `sudo`, `--force`, `--unsafe-perm` or a changed npm prefix to get past a permission error; report it with the fix from the "Stuck?" table in `<SKILL_DIR>/../../docs/getting-started.md` instead.
- Context7 sign-in: run `ctx7 login` so the user signs in in their browser. Never ask for an API key in chat, never write a key into a file, never print one.
- Never edit `.env*`, key or credential files.

## Step 5 - Prove it works

Run the "Try it" commands from each reference and show the user what came back in one line each (for example the page title Playwright read, the library ID Context7 found). Tell them how to start each tool from now on.

## Report

```
Machine: node <version> | npm <version> | git <version>
Agents: <each picked AI tool - version, or not installed>
- Playwright CLI: installed | already there | skipped | failed (first error) - <version>, skill in <path>
- Context7 CLI: ...
- Caveman: ...
Files written: <path - what it is>
Try it: <one example prompt per tool>
Needs your call: <anything left, with the question>
```

## Rules

- Every command comes from a reference file. If a reference does not cover the user's case (another agent, another OS), say so and point to the official page it links; do not guess.
- To update these helpers, use the `update-plugins` skill.
- Ask before installing or removing anything; one yes covers the plan you showed, nothing more.
- Do not commit or push. Mention which new files the user may want to commit (for example `.claude/skills/playwright-cli/`).
- Plain words first: say what a tool is for before its commands.
- ASCII only, no emojis.
