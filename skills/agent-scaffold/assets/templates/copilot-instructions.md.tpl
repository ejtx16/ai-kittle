# Copilot CLI instructions

@AGENTS.md

## Copilot specifics

- Guard hooks: `.github/hooks/agent-guard.json` runs `.claude/hooks/guard.js` on `preToolUse` (deny secret leaks, force push, destructive git and wipes; ask on single deletes; installs and setup run freely), `prompt-guard.js` on `sessionStart`, `activity-logger.js` on `postToolUse`. Start `copilot` from this folder (the one that holds `.github/` and `.claude/`) so the relative paths resolve.
- Copilot has no repo-level deny list. For hard enforcement launch with flags, for example:

```bash
copilot --deny-tool "shell(git push --force*)" --deny-tool "shell(git push -f*)" --deny-tool "shell(git reset --hard*)" --deny-tool "shell(git clean -f*)"
```

- Path-scoped instructions: `.github/instructions/*.instructions.md` (generated from `.claude/rules/`; edit the source).
- Skills: `.github/skills/*` (generated from `.claude/skills/`; edit the source, then re-run the mirror step). Custom agents: `.github/agents/*.agent.md`.
- After a plugin update (`/ai-kittle:update`, then restart `copilot`), `/ai-kittle:update refresh` brings the guard hooks here up to the new version.
