# Playwright CLI

Official docs: <https://playwright.dev/agent-cli/introduction> (also `/installation`, `/skills`, `/configuration` under the same address). Read them when this page does not cover a case.

## What it is

A command-line tool that lets an AI agent drive a real web browser: open a page, click, type, take a screenshot. Each command prints the page state and saves a *snapshot* (a text map of the page with a short reference for every element), so the agent knows what to click next. Works with Chrome, Firefox, WebKit and Edge. Runs headless (no window) by default.

- npm package: `@playwright/cli`. Command: `playwright-cli`.
- Needs Node.js 20 or newer. Inside a project that already uses Playwright, that project needs Playwright 1.59 or newer.

**CLI or MCP?** Playwright also has an MCP server. The CLI is the lighter choice for coding agents: the agent runs shell commands, it costs fewer tokens and it is headless by default. The MCP server is set up with a JSON config in the AI tool, costs more tokens and opens a visible browser by default. This skill sets up the CLI only.

## Check

```bash
playwright-cli --version
```

Agent skill present: `.claude/skills/playwright-cli/` (Claude layout) or `.agents/skills/playwright-cli/` (agents layout) in the project.

## Install

1. The command, for the whole computer:

   ```bash
   npm install -g @playwright/cli@latest
   playwright-cli --help
   ```

2. The workspace and a browser, from the project folder. This creates a `.playwright/` folder, adds the output folder `.playwright-cli/` to `.gitignore` and downloads the browser if it is missing:

   ```bash
   playwright-cli install
   ```

   Another browser, or the system libraries Linux needs:

   ```bash
   playwright-cli install-browser firefox
   playwright-cli install-browser --with-deps
   ```

3. The agent skill, so the agent knows the commands:

   | Agent | Command | Writes |
   | --- | --- | --- |
   | Claude Code | `playwright-cli install --skills` | `.claude/skills/playwright-cli/` |
   | Copilot CLI, Cursor CLI, Antigravity CLI (`agy`), Codex CLI | `playwright-cli install --skills=agents` | `.agents/skills/playwright-cli/` |
   | Claude Code and any other | run both commands | both folders |

   The four agents in the second row share that folder: run the command once.

   Add `-g` to install the skill for your user account instead of this project (`~/.claude/skills` or `~/.agents/skills`).

Already using Playwright in the project? It can run without the global install: `npx playwright cli --help`.

## Try it

```bash
playwright-cli open https://playwright.dev
playwright-cli snapshot
playwright-cli screenshot
playwright-cli close
```

Example prompt for the agent: *"Use playwright-cli to open http://localhost:3000, click Sign in and tell me what the page says."*

## Commands worth knowing

| Command | Does |
| --- | --- |
| `open [url]`, `goto <url>` | Start a browser, go to a page |
| `click <target>`, `fill <target> <text>`, `type <text>`, `press <key>` | Act on the page |
| `snapshot`, `screenshot`, `pdf` | Read or capture the page |
| `console`, `requests` | Browser console messages and network requests |
| `tab-list`, `tab-new [url]`, `tab-close` | Tabs |
| `close`, `close-all`, `kill-all` | Stop browsers |
| `-s=<name> <command>` | Use a named session, so two jobs do not share one browser |

Options for `open`: `--headed` (show the window), `--browser=chrome|firefox|webkit|msedge`, `--mobile` or `--device="iPhone 15"`, `--persistent` or `--profile=./my-profile` (keep cookies between runs). Settings file: `.playwright/cli.config.json` in the project; `playwright-cli config-print` shows the merged settings while a browser is open.

## Remove

```bash
npm uninstall -g @playwright/cli
```

Then delete the skill folder(s) listed under Install and the `.playwright/` folder if you no longer want them.

## Stuck?

| Problem | Fix |
| --- | --- |
| `playwright-cli` "is not recognized" / "command not found" | Close and reopen the terminal. Still failing: run the npm install again and read its last line. |
| Browser fails to start on Linux | `playwright-cli install-browser --with-deps` |
| Agent does not use it | Check the skill folder exists for your agent (table in Install), then restart the agent in the project folder. |
| Want to watch what it does | Add `--headed` to `open`. |
