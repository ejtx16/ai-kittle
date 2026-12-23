# Getting started

For people who are new to AI coding tools or to the terminal. It takes about five minutes. Know this already? Use the [Quick start](../README.md#quick-start).

**What you will have at the end:** an AI assistant that understands your project and is stopped from doing the most dangerous things in it.

## Step 1 - Open a terminal

The terminal is a window where you type commands. Copy a command from this page, paste it, and press Enter.

- **Windows:** open the Start menu, type "PowerShell" and open it.
- **Mac:** press Cmd + Space, type "Terminal" and open it.

## Step 2 - Check Node.js and git

The plugin runs on Node.js. Git keeps the history of your code.

```bash
node -v
git --version
```

You should see two version numbers. Node must be **18 or higher**, for example `v22.11.0`.

"Not recognized" or "command not found"? Install the missing one, then close the terminal and open it again:

- Node.js: <https://nodejs.org> (pick **LTS**)
- git: <https://git-scm.com/downloads>

## Step 3 - Install an AI tool

Pick one. Already have one? Go to Step 4.

| Tool | Command | You also need |
| --- | --- | --- |
| Claude Code | `npm install -g @anthropic-ai/claude-code` | A Claude account (Pro, Max, Team or API) |
| GitHub Copilot CLI | `npm install -g @github/copilot` | A GitHub account with Copilot |

Then type `claude` or `copilot` and follow the sign-in steps. Type `/exit` when you are done.

## Step 4 - Install the plugin

**Claude Code.** Go into your project folder first. Replace `path/to/your-project` with the real folder:

```bash
cd path/to/your-project
claude plugin install ai-kittle --marketplace ejtx16/ai-kittle --scope project
```

This turns the plugin on in this project only. Want it in all your projects? Leave out `--scope project`.

**Copilot CLI.** Run both commands, one after the other:

```bash
copilot plugin marketplace add ejtx16/ai-kittle
copilot plugin install ai-kittle@ai-kittle
```

In Copilot the plugin is on in every folder.

**Check it:** type `claude plugin list` or `copilot plugin list`. You should see `ai-kittle`.

## Step 5 - Check your computer

Start your tool inside the project folder: type `claude` or `copilot`. Then type:

```text
/ai-kittle:update doctor
```

It lists what is missing and how to install it on your system. It changes nothing.

## Step 6 - Set up your project

First a preview. It shows the files it would make and writes nothing:

```text
/ai-kittle:agent-scaffold both --dry-run
```

Happy with the list? Run it for real:

```text
/ai-kittle:agent-scaffold both
```

Then type `/exit` and start the tool again. The safety guard is now on.

## Step 7 - Try the guard

Ask the AI these two things:

| Ask | What should happen |
| --- | --- |
| "Read the .env file." | It is refused. That file is for passwords |
| "Delete the node_modules folder." | It just does it. `npm install` brings the folder back |

## What now?

- "Explain this project to me."
- "Is this ready to commit?" runs the checks of your project.
- "Is my setup working?" tests everything the plugin set up.

## Words to know

Plugin, skill, hook, sub-agent, `AGENTS.md` and rules are explained in the [glossary](../README.md#glossary). A few more:

| Word | Meaning |
| --- | --- |
| **Repository (repo)** | Your project folder, tracked by git |
| **Commit** | A saved snapshot of your code in git |
| **Guard** | The hook in this plugin that blocks dangerous actions |
| **.env file** | A file that holds passwords and keys. The AI should never read it |
| **Force push** | Replacing the shared code on GitHub with yours. It can erase the work of teammates |

## Stuck?

Not sure what is wrong? Type `/ai-kittle:update doctor` for your computer, or `/ai-kittle:verify-setup` for everything.

| Problem | Fix |
| --- | --- |
| `claude` or `copilot` is "not recognized" or "not found" | Close the terminal and open it again. Still wrong? Repeat Step 3 |
| `npm` is "not recognized" | Node.js is missing. Repeat Step 2 |
| `running scripts is disabled on this system` (Windows) | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` in PowerShell, then open it again |
| Permission error during `npm install -g` (Mac, Linux) | Install Node with nvm, which needs no special rights: <https://github.com/nvm-sh/nvm> |
| `Marketplace "ai-kittle" already registered` | Not a problem. Go on with the next command |
| The plugin is "disabled", or the `/ai-kittle:` commands are missing | In Claude Code the plugin is on per project. Go into the right folder, or repeat Step 4 there |
| The AI does not react to your request | Restart it inside the project folder and type the command instead of asking |
| The guard does nothing | Restart the tool in the project's main folder. Set up with an older plugin version? Update, then type `/ai-kittle:update refresh` |
| The guard does nothing in Codex | Type `/hooks` in Codex and approve the hooks. On Windows you also need Codex 0.141 or newer: `npm install -g @openai/codex@latest` |
