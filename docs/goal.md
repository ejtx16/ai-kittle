# Goal

Why `ai-kittle` exists and what it should stay. To install or use it, see the [README](../README.md).

## In one sentence

Teach the basics of AI coding tools with small working examples, and give teams a setup they can make their own.

## Who it is for

- **Beginners.** Every basic below has a real example here that you can open, read and change. Start with [Getting started](getting-started.md).
- **Experienced developers and teams.** A tested starting point: rename it with `node scripts/rebrand.js` and build your own setup on top.

## The basics it teaches

| Basic | What it is | Example here |
| --- | --- | --- |
| `AGENTS.md`, `CLAUDE.md` | Project notes the AI reads first | Written into your project by `agent-scaffold` |
| Rules | Shorter notes, one topic each | `.claude/rules/`, with copies for the other tools |
| Hooks | Scripts that run before or after the AI acts | The safety guard |
| Sub-agents | A helper AI with one job | `git-reconciler`, which fixes git conflicts |
| Skills | A task written as steps the AI follows | The six [skills](../README.md#the-six-skills) |
| Plugins | A package a team installs once | This repository |

## How we decide

- **Plain words first.** Explain the idea, then the detail.
- **One good example per basic.** No second way to do the same thing.
- **Same behaviour in every tool.** Where a tool differs, say so. For example, Codex cannot ask a question from a hook.
- **One source, many copies.** Rules, skills and the guard are written once under `.claude/`. The other tools get generated copies.
- **Preview before change.** You can see every file before it is written.
- **Safe by default.** The guard blocks secrets and destructive commands, and asks before smaller risks such as deleting one file.
- **No brand lock-in.** A name, owner or repository appears only where `scripts/rebrand.js` can change it.

## What it is not

- Not a framework that covers every feature of every tool.
- Not a replacement for the official docs of each tool.
- Not a security product. The guard is a safety net, not a lock.

## Done well looks like

- A beginner installs it in about five minutes and can say what each generated file is for.
- A team renames it and shares it from its own repository in under an hour.
- `node skills/agent-scaffold/scripts/verify.js --self` passes after every change.
