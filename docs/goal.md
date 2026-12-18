# Goal

Why the `ai-kittle` plugin exists, and what it should stay. For install steps and commands, see the [README](../README.md).

## Main purpose

Teach the basics of working with AI coding agents, using Claude Code and GitHub Copilot as the two examples:

| Basic | What a beginner should understand | Where to see it here |
| --- | --- | --- |
| `CLAUDE.md` and `AGENTS.md` | The plain-English project notes the AI reads before it touches the code | Written into your project by `agent-scaffold` |
| Rules / instructions | Smaller notes on one topic each (tech stack, design patterns, business requirements) | `.claude/rules/` for Claude Code, `.github/instructions/` for Copilot, same content |
| Hooks | Scripts that run before or after the AI acts, used here as a safety guard | The guard `agent-scaffold` installs |
| Sub-agents | A helper for one job that the main AI calls in | `git-reconciler`, which fixes git conflicts |
| Skills | A task written down as steps the AI follows | `agent-scaffold`, `code-quality`, `agent-tools`, `update` |
| Plugins | The package that carries skills and sub-agents so a team can install them once | This repository |

## What it ships

Four skills, each a small, working example of a skill a team would really use:

| Skill | Job |
| --- | --- |
| `agent-scaffold` | Sets up any repo so the AI can work there safely: project notes, rules, the safety guard and helpers. Copies the structure of existing code; a brand-new project gets starter guides instead. `--fast` writes draft notes in seconds, and a later full run completes them |
| `code-quality` | Runs the repo's own lint, format, typecheck, test and build commands, reviews the changes against a checklist, fixes what is safe and reports the rest. No setup needed |
| `agent-tools` | Installs and checks three helpers, explained in plain English: Playwright CLI (a real browser), Context7 CLI (current library docs) and Caveman (short answers) |
| `update` | Updates the plugin in Claude Code and Copilot CLI with one command and explains what changed, then refreshes a project's guard files to the new version after a preview |

## Who it is for

- **Beginners.** A training ground: every basic above has a small, real, working example in this repository that can be opened, read and changed. The README has a glossary, a five-minute install and a "Stuck?" table; there is also a plain-English overview page for people who do not write code.
- **Teams in a company.** A starter template: clone it, put your own name on it with `node scripts/rebrand.js`, and build your team's own setup on top.

## What this means for the work

- Plain words first. Explain the idea before the detail.
- Small, readable examples beat many features.
- One working example of each basic is enough. Do not add a second way to do the same thing.
- Everything works the same for Claude Code and Copilot where the tools allow it, so the reader learns the idea and not one tool. Where they differ (for example, Copilot CLI has no per-project install), say so plainly.
- Preview before change. Setup offers a dry run first, so the reader sees every file before it is written.
- No brand lock-in. A name, owner or repository appears only where `scripts/rebrand.js` can change it; the current values live in `brand.json`.
- Safe by default. The guard blocks secrets and destructive commands, and asks before less severe ones (deleting one file, `git clean`, removing a branch), so a beginner can try things without fear.

## What it is not

- Not a full framework that covers every feature of either tool.
- Not a replacement for the official documentation. It points there for depth.
- Not a security product. The guard is a safety net, not a lock: it catches the common cases, not every trick.

## Done well looks like

- A person who has never used an AI coding tool can install the plugin in about five minutes, run it on a project and explain what each generated file is for.
- A team can rebrand it with one command and share it from its own repository in under an hour.
- After any change, `node skills/agent-scaffold/scripts/verify.js --self` still passes.
