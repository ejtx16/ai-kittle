# agent-tools

**In one sentence:** it installs three free helpers for your AI coding tool, checks that they work and explains each one.

## The three helpers

| Helper | The problem | What the AI can do with it |
| --- | --- | --- |
| **Playwright CLI** | The AI writes web pages but cannot see them | Open your site in a real browser, click, fill in forms and take screenshots |
| **Context7 CLI** | The AI may use functions that no longer exist | Read the current docs of a library before it writes code |
| **Caveman** | AI answers can be long | Answer briefly and keep the technical detail. This also uses fewer tokens |

Take one, two or all three. You can remove them later.

## How to start it

Start `claude` or `copilot` in your project folder. See what you have first; this changes nothing:

```text
/ai-kittle:agent-tools all --check
```

Then install:

```text
/ai-kittle:agent-tools all
```

Or ask: "Let the AI use a browser", "Give the AI the latest docs for my libraries", "Set up Playwright for Cursor and Codex".

| Type after it | Result |
| --- | --- |
| `all`, or `playwright`, `context7`, `caveman` | Which helpers |
| `claude`, `copilot`, `cursor`, `agy`, `codex` | Which AI tools to set them up for (default: the one you are using) |
| `both` | Claude Code and Copilot CLI |
| `all-agents` | Every one of the five on your computer |
| `--check` | Only reports. Changes nothing |
| `--remove` | Uninstalls |

**You need** Node.js 20 or higher for Playwright and 22.13 or higher for Context7. Type `node -v` to see yours.

## What happens

1. It checks your computer and what is already installed.
2. It shows every command and every file it will write, and **waits for your yes**.
3. It installs the helpers one by one and tries each of them.
4. It gives you a short report with an example for each helper.

It never uses `sudo` or `--force` to get past an error, and never asks you to paste a password or key into the chat.

## Try them

- **Playwright:** *"Use playwright-cli to open http://localhost:3000 and tell me if the login form works."*
- **Context7:** *"Use ctx7 to check the current React docs for useEffect, then fix this component."*
- **Caveman:** type `/caveman` to turn it on. Say "stop caveman" to turn it off.

## Good to know

- **Context7** needs a free sign-in in your browser before it connects to an AI tool.
- **Caveman** is on for all projects in Cursor, Antigravity and Codex. Its uninstall command removes it from every AI tool at once. New to AI tools? Full sentences are easier to learn from, so try it later.
- **What to commit.** Playwright adds `.claude/skills/playwright-cli/` or `.agents/skills/playwright-cli/`; commit it for your team. Its output folder `.playwright-cli/` is added to `.gitignore`.
- **This is code from others:** Microsoft (Playwright), Upstash (Context7) and an independent developer (Caveman). You are told before anything from the internet runs.
- **Why command-line tools and not MCP servers?** They are simpler to set up and use fewer tokens.

## Words to know

- **CLI:** a program you use by typing commands.
- **Token:** a small piece of text. AI use is measured and billed in tokens.
- **MCP server:** another way to connect a tool to an AI.

## Learn more

- Helpers: [Playwright CLI](https://playwright.dev/agent-cli/introduction), [Context7 CLI](https://context7.com/docs/clients/cli), [Caveman](https://github.com/JuliusBrussee/caveman)
- AI tools: [Cursor CLI](https://cursor.com/docs/cli/installation), [Antigravity CLI](https://antigravity.google/docs/install/?tab=cli), [Codex CLI](https://github.com/openai/codex)
