# The AI tools (agents)

The five AI tools this skill can set the helpers up for. Install only the ones the user asks for; each row is separate. Checked 2026-12 against the official docs through Context7 (`ctx7 docs`): `/websites/cursor_cli`, `/google-antigravity/antigravity-cli`, `/websites/antigravity_google_cli`, `/openai/codex`.

## Check

| Agent | Argument | Command | Signed in? |
| --- | --- | --- | --- |
| Claude Code | `claude` | `claude --version` | `claude auth status` |
| GitHub Copilot CLI | `copilot` | `copilot --version` | start `copilot`, it asks when needed |
| Cursor CLI | `cursor` | `agent --version` (also installed as `cursor-agent`) | `agent status` |
| Antigravity CLI | `agy` | `agy --version` | start `agy`, it asks when needed |
| OpenAI Codex CLI | `codex` | `codex --version` | `codex login status` |

`agent` is a common name. If `agent --version` answers but it is not Cursor, use `cursor-agent`.

## Install

The Cursor and Antigravity commands download a script and run it. Tell the user this in the plan and wait for the yes.

| Agent | Windows (PowerShell) | macOS, Linux, WSL |
| --- | --- | --- |
| Claude Code | `npm install -g @anthropic-ai/claude-code` | same |
| GitHub Copilot CLI | `npm install -g @github/copilot` | same |
| Cursor CLI | `irm 'https://cursor.com/install?win32=true' \| iex` | `curl https://cursor.com/install -fsS \| bash` |
| Antigravity CLI | `irm https://antigravity.google/cli/install.ps1 \| iex` | `curl -fsSL https://antigravity.google/cli/install.sh \| bash` |
| OpenAI Codex CLI | `npm install -g @openai/codex` | same |

Close and reopen the terminal, then run the Check command again.

## Sign in

The user does this in their own terminal; it opens the browser. Never ask for a password or key in the chat.

| Agent | Command |
| --- | --- |
| Claude Code | `claude`, then follow the steps on screen |
| GitHub Copilot CLI | `copilot`, then follow the steps on screen |
| Cursor CLI | `agent login` |
| Antigravity CLI | `agy`, then sign in with Google |
| OpenAI Codex CLI | `codex`, then pick "Sign in with ChatGPT" |

## Where each one looks for project skills and rules

| Agent | Skills | Rules |
| --- | --- | --- |
| Claude Code | `.claude/skills/` | `CLAUDE.md`, `.claude/rules/` |
| GitHub Copilot CLI | `.agents/skills/`, `.github/skills/` | `AGENTS.md`, `.github/copilot-instructions.md` |
| Cursor CLI | `.cursor/skills/`, `.agents/skills/`, `.claude/skills/` | `.cursor/rules/`, `AGENTS.md`, `CLAUDE.md` |
| Antigravity CLI | `.agents/skills/` | `.agents/rules/`, `AGENTS.md`, `GEMINI.md` |
| OpenAI Codex CLI | `.agents/skills/` | `AGENTS.md` |

Copilot, Cursor, Antigravity and Codex share `.agents/skills/`: a skill put there once serves all four, and removing it removes it for all four.

## Stuck?

| Problem | Fix |
| --- | --- |
| `agy` "is not recognized" / "command not found" | Reopen the terminal. The program is in `%LOCALAPPDATA%\agy\bin` on Windows and `~/.local/bin` elsewhere; that folder must be on PATH. |
| Codex cannot see a new skill | Restart `codex` in the project folder. |

## Official docs

- Cursor CLI: <https://cursor.com/docs/cli/installation>
- Antigravity CLI: <https://antigravity.google/docs/install/?tab=cli>
- Codex CLI: <https://github.com/openai/codex>
