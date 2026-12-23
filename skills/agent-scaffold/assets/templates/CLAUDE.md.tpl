# CLAUDE.md

@AGENTS.md

## Claude Code specifics

- Hooks and permission rules live in `.claude/settings.json` (`permissions.deny` / `permissions.ask` run before the `PreToolUse` guard). Scripts: `.claude/hooks/guard.js`, `prompt-guard.js`, `activity-logger.js`.
- Rules are auto-loaded from `.claude/rules/`. They are the source: other tools' copies (`.github/instructions/`, `.cursor/rules/`, `.agents/rules/`) are generated from them.
- Skills: `.claude/skills/*`, also the source; other tools' copies (`.github/skills/`, `.agents/skills/`) are generated from them. Sub-agents: `.claude/agents/*` (invoke via `/agents` or by asking for the task).
- Regenerate this bootstrap with the `agent-scaffold` skill of the `ai-kittle` plugin: `/ai-kittle:agent-scaffold`, followed by the tools to set up. After editing a rule file or a skill run the mirror step so the other tools stay in sync.
- After a plugin update (`/ai-kittle:update`, then a restart), `/ai-kittle:update refresh` brings the guard hooks and settings here up to the new version.
