# agent-tools

**In one sentence:** it installs three free helpers that make your AI coding tool more useful, checks they work and explains each one as it goes.

## The three helpers

| Helper | The problem it solves | What the AI can do with it |
| --- | --- | --- |
| **Playwright CLI** | The AI writes web pages but cannot see them. | Open your site in a real browser, click buttons, fill forms, take screenshots and tell you what broke. |
| **Context7 CLI** | The AI learned from old code, so it sometimes uses functions that no longer exist. | Read the current docs for the exact library version you use before it writes code. |
| **Caveman** | AI answers can be long and wordy. | Answer in short, plain sentences that keep every technical detail, which also saves tokens (the units AI use is measured and billed in). |

You can install one, two or all three. Each is separate; you can remove any of them later.

## What it does for you

1. **Checks your computer** has what each helper needs (Node.js and npm, the right version).
2. **Looks for what is already installed**, so it does not install anything twice.
3. **Shows you the plan** - every command, and every file or folder it will create - and **waits for your yes**.
4. **Installs** the helpers you picked, one command at a time.
5. **Tries each one** and shows you the result, for example the title of a web page Playwright opened.
6. **Gives you a short report** and an example prompt for each helper.

It plays it safe: it never installs anything without asking, never uses `sudo` or `--force` to get past an error, and never asks you to paste a password or API key into the chat.

## Before you start

1. Install the `ai-kittle` plugin (see the main README).
2. Check Node.js: run `node -v`. Playwright needs **20 or higher**, Context7 needs **22.13 or higher**. Older? Install the **LTS** version from <https://nodejs.org>, then close and reopen the terminal. The skill also checks your computer for you before it installs anything (the same check as `/ai-kittle:update doctor`).
3. Open a terminal **inside your project folder** and start your AI tool: `claude` or `copilot`.

## How to start it

### Option 1: just ask (works in Claude Code and Copilot CLI)

- "Set up Playwright CLI, Context7 and Caveman."
- "Let the agent use a browser."
- "Give the AI the latest docs for my libraries."
- "Make your answers shorter."
- "Which agent tools do I have installed?"

### Option 2: type the command (Claude Code and Copilot CLI)

```
/ai-kittle:agent-tools all
```

| Type after it | Result |
| --- | --- |
| `all` | all three helpers |
| `playwright`, `context7` or `caveman` | only that one (you can list two) |
| `claude`, `copilot` or `both` | which AI tool to set them up for (default: the one you are using) |
| `--check` | only reports what is installed; changes nothing |
| `--remove` | uninstalls instead |

**Not sure yet? Start with:** `/ai-kittle:agent-tools all --check`

## After it is set up

Try these prompts:

- **Playwright:** *"Use playwright-cli to open http://localhost:3000 and tell me if the login form works."*
- **Context7:** *"Use ctx7 to check the current React docs for useEffect, then fix this component."*
- **Caveman:** type `/caveman` to turn it on, say "stop caveman" to turn it off.

## Good to know

- **Some helpers work better in one tool.** Playwright and Caveman set up for both Claude Code and Copilot. Context7 has a one-command setup for Claude Code; in Copilot it still works, but you say "use ctx7" in your prompt.
- **What to commit.** Playwright adds a skill folder to your project (`.claude/skills/playwright-cli/` or `.agents/skills/playwright-cli/`); commit it so teammates get it too. Its `.playwright/` work folder is added to `.gitignore` automatically.
- **Caveman is a matter of taste.** If you are new to AI tools, the normal full sentences are easier to learn from. Try Caveman once you know your way around.
- **Third-party code.** These helpers come from Microsoft (Playwright), Upstash (Context7) and an independent developer (Caveman). The skill tells you before it runs anything downloaded from the internet.

## Words you might not know

- **CLI:** a program you use by typing commands in the terminal.
- **npm / npx:** tools that come with Node.js. `npm install -g` installs a program for your whole computer; `npx` runs one without installing it.
- **Headless browser:** a browser that runs without a window on screen. The AI does not need to see it.
- **Snapshot:** a text map of a web page that tells the AI which buttons and fields are on it.
- **Token:** a small piece of text. AI tools measure how much they read and write in tokens.
- **MCP server:** another way to plug a tool into an AI. This skill uses the CLIs instead because they are simpler and cheaper.

## Learn more

- Playwright CLI: <https://playwright.dev/agent-cli/introduction>
- Context7 CLI: <https://context7.com/docs/clients/cli>
- Caveman: <https://github.com/JuliusBrussee/caveman>
