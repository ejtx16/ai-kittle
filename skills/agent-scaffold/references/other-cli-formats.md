# Cursor CLI, Antigravity CLI and Codex CLI formats (verified 2026-12)

Sources: cursor.com/docs (now served from docs.grok.com), `/google-antigravity/antigravity-cli` and `/openai/codex` through Context7, and the programs themselves (Cursor CLI 2026.12.15, agy 1.6.2, Codex 0.131 to 0.180). "Tested" below means run against the real program, not only read in its docs.

## Files

| Purpose | Cursor CLI | Antigravity CLI (`agy`) | Codex CLI |
| --- | --- | --- | --- |
| Instructions | `AGENTS.md`, `CLAUDE.md` | `AGENTS.md`, `GEMINI.md` | `AGENTS.md` |
| Rules | `.cursor/rules/*.mdc` | `.agents/rules/*.md` (flat, 24 KB each) | none: `AGENTS.md` names the files in `.claude/rules/` |
| Skills | `.agents/skills/`, `.cursor/skills/`, `.claude/skills/` | `.agents/skills/` | `.agents/skills/` |
| Sub-agents | `.cursor/agents/*.md` (wins over `.claude/agents/`) | `.agents/agents/*.md` | `.codex/agents/*.toml` |
| Hooks | `.cursor/hooks.json` | `.agents/hooks.json` | `.codex/hooks.json` |

The three share the skill copies in `.agents/skills/`. Those copies keep their `.claude/rules/` paths, because `.claude/` is always in a scaffolded repo.

`@path` in `AGENTS.md`: Copilot includes the file; Antigravity and Codex see only the path. That is why the template tells the agent to read each named file.

## Rule frontmatter

| Scope | Cursor `.mdc` | Antigravity |
| --- | --- | --- |
| Always | `alwaysApply: true` | `trigger: always_on` |
| By file | `globs: **/*.ts, **/*.tsx` with `alwaysApply: false` | `trigger: glob` and `globs: "**/*.ts, **/*.tsx"` |

Both take `description`. Antigravity also has `model_decision` and `manual`.

## Sub-agents

- Cursor: Markdown with `name`, `description`, `model: inherit`.
- Antigravity: Markdown with `name`, `description`, `subagent: true`. Leave `tools` out: a misspelled tool name can hang the agent.
- Codex: TOML with `name`, `description`, `developer_instructions`.

## Hooks

| | Cursor CLI | Antigravity CLI | Codex CLI |
| --- | --- | --- | --- |
| Shape | `version: 1`, camelCase events under `hooks`, each entry `{command, timeout}` | named groups at the top level; `PreToolUse` and `PostToolUse` entries `{matcher, hooks: [...]}`, `SessionStart` a flat list | the Claude Code shape under `hooks` |
| Folder a command runs in | project root | the folder of `hooks.json`, hence `../.claude/hooks/` | the folder Codex was started in |
| Guard events | `beforeShellExecution`, `beforeMCPExecution`, `preToolUse` | `PreToolUse` | `PreToolUse` |
| Input | the command on the event; else `tool_name`, `tool_input` | `toolCall: {name, args}` with `CommandLine`, `Path`, `Content`, ... | `tool_name`, `tool_input`; edits are an `apply_patch` patch in `tool_input.command` |
| Answer | `{permission, user_message, agent_message}`; exit 2 also denies | `{decision, reason}`; always answer, since `{}` was a deny before 1.5.30 | the Claude Code answer |
| "Ask" | shell and MCP events only | yes; denied in print mode (`-p`) | not supported |
| Must be approved first | the workspace trust question | - | trust the folder, then approve the hooks with `/hooks`, again after every change |

Where a hook cannot prompt, `guard.js` turns "ask" into "deny" with a reason that sends the agent back to the user.

Notes:

- **Codex on Windows needs 0.141 or newer.** Tested: 0.131, 0.133 and 0.140 run no project hooks there; 0.141 and later do. `doctor.js` warns about it.
- **Codex skips hooks that were not approved,** without a message in `codex exec`. Tested on 0.180.
- **Cursor also runs the hooks in `.claude/settings.json`.** Both guards then see a call and the stricter answer wins; the logger writes one line, not two.
- **Grok Build** (`grok`), which Cursor's docs now lead to, reads `.cursor/hooks.json` too. Its payload has `toolName` and `toolInput`, it cannot prompt, and its hooks are approved with `/hooks-trust`. The guard answers it in its own format; this follows its docs and is not tested against the program.
- The three hooks files may hold the user's own hooks, so the scaffold merges into them and replaces only its own entries.
