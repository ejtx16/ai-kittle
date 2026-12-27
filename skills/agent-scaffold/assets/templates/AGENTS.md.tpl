# AGENTS.md

Guidance for AI coding agents working in this repo. Canonical file: Copilot, Cursor, Antigravity and Codex read it directly, Claude Code through `CLAUDE.md`.

## Project

<!-- agent-scaffold: 3-5 lines. What the system is, who uses it, the stack in one line, sibling repos if any. Delete this comment. -->
{{PROJECT_NAME}} ({{PROJECT_KIND}}).

## General Principles

- Generate concise, short solutions for new modules or code.
- Watch for over-engineering, oversized files needing refactor.
- Watch for weird syntax/style mismatching rest of codebase.
- Watch for obvious bugs and blast radius of errors.
- No emojis or special characters in comments.
- Write activity-log.md in /docs to refer back if confused.
- Run major changes by user first dont execute blindly.
- Review existing files before refactor or change.
- Markdown files use kebab naming (ex. some-description-changes.md).
- Comments: one-liner, one sentence.

## Code Quality

- Right data structures and algorithms for problem.
- Don't expose data needlessly (least privilege).
- No external libraries unless absolutely necessary.
- Use project dependency file for correct versions.
- Avoid redundancy unless improves usability.

## Version Control

- Commit after significant changes, clear messages.
- Keep commits focused, atomic.
- No auto-push any branch.
- Don't auto-commit activity logs and docs. Exception: the decision log goes in the same commit as the change it records.
- Access only these repositories: {{REPO_ALLOWLIST}}

## Architecture decisions

- Log: `{{ADR_LOG}}`. Read it before you propose or change architecture.
- Right after an architectural decision is made, add one bullet at the end, one sentence: `- YYYY-MM-DD: Use <choice> for <purpose> because <reason>.`
- Architectural means costly to reverse or affecting several modules: framework, database, auth, API style, folder structure, state management, hosting, a new major dependency. Not bug fixes, styling or small refactors.
- Log only what was decided, never options still open or guesses. When a decision changes, add a new bullet that names the old one; never edit or delete old bullets.

## AI Restrictions

- No customer personal data - names, contacts, account numbers, transactions (unless approved exemption).
- No credentials - passwords, API keys, tokens, connection strings.
- Always check npm/yarn install/download safe, verify via {{REGISTRY_HOST}}

## Always-apply standards

Each line below names a file. If its content is not already in your context, read the file before you start.

{{RULES_IMPORTS}}

## Scoped guidance (read on demand)

- `.claude/rules/design-notes.md` - code templates, design system, layer map. Read before UI or layer work.

## Hooks (agent guard)

{{HOOKS_SUMMARY}}

## Skills

{{SKILLS_LIST}}

## Sub-agents

{{AGENTS_LIST}}
