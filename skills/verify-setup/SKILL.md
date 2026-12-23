---
name: verify-setup
description: Test that what this plugin set up really works - the computer, the agent-tools helpers (Playwright CLI, Context7 CLI, Caveman and their skills in Claude Code, Copilot CLI, Cursor CLI, Antigravity CLI and Codex CLI) and the agent-scaffold files and safety guard in the current project - by running each one, then list what is broken with its fix. Use when the user asks whether their setup, agent tools, scaffold, guard or hooks work, wants to test them after an install or update, or says one of them is not working.
---

# verify-setup

Run a real test of each part and report what works, what does not and how to fix it. The user may be new to terminals: use plain words and never show raw JSON.

## Setup

- `V="<SKILL_DIR>/scripts/verify-setup.js"`, where `SKILL_DIR` is the directory containing this SKILL.md.
- Arguments: any of `computer`, `tools`, `scaffold` limit the parts, passed as `--only tools,scaffold` (default: all three).
- Target = the current working directory.

## Step 1 - Test

```bash
node "$V" .
```

It takes about 10 seconds, up to a few minutes on a slow connection. It changes nothing in the project: the browser test runs in a temporary folder against a page served from this computer. The Context7 test needs the internet.

| Part | What is tested |
| --- | --- |
| `computer` | Node.js, npm, git, the AI tools and the rest of the computer check |
| `tools` | Playwright opens a page and reads its title; Context7 finds a library; each AI tool on this computer has both skills; where Caveman is on |
| `scaffold` | The guard gives the right answer to about 150 sample commands in the format of each of the five AI tools; each tool set up in the project has its hook wiring, sub-agent and copies of the rules and skills; the project notes have no placeholders left |

## Step 2 - Report

`working` is false when anything has `status` `fail`. Start with one sentence that says whether everything works. Then show one table per part: name, result, `detail`. Results: `ok` = works, `warn` = works but something is missing, `fail` = broken, `info` = not set up. Something not set up is not a problem; say it is optional.

For each `fail` and `warn`, give the `fix`, failures first. When several AI tools lack a skill, ask which ones the user really uses before suggesting them all.

Say what the test cannot see:

- **The running session.** The guard is tested by calling it directly. To confirm that Claude Code loaded it, the user types `/hooks` and looks for PreToolUse; in Codex, `/hooks` must show the hooks as approved, or the guard is off; in Copilot, Cursor and Antigravity, restart it in this folder. After any change, restart the AI tool.
- **Context7 sign-in.** Looking up docs works without it; only `ctx7 setup` needs it.

## Step 3 - Offer the fix

Ask once whether to fix what was found. On yes, use the skill that owns it, then run Step 1 again and report the new result:

| Problem | Skill |
| --- | --- |
| A helper is missing or broken, or its skill is missing | `agent-tools` |
| Guard, hook or settings check failed in a project | `update` with `refresh` |
| Scaffold files missing, notes still drafts, or an AI tool is not set up in the project | `agent-scaffold` |
| A helper or plugin is old | `update-plugins` |

## Rules

- Report only what the test showed. If a part could not be tested, say so; do not count it as working.
- Install, edit and delete nothing before the yes.
- Do not commit or push.
