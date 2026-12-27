---
name: agent-scaffold
description: Scaffold the AI-agent setup of a repository for Claude Code, GitHub Copilot CLI, Cursor CLI, Antigravity CLI (agy) and OpenAI Codex CLI - AGENTS.md / CLAUDE.md / copilot-instructions.md, rule files, guard hooks (deny secret leaks, force push and destructive deletes, ask on single deletes, let setup and installs run), frontend/backend and code-quality skills, and a git-reconciler sub-agent, and an ADR decision log in docs/. Use whenever the user wants to set up, bootstrap or regenerate agent config, rules, hooks, permissions, skills or sub-agents for a project, says "scaffold agents", "set up claude, copilot, cursor, agy or codex for this repo", "generate CLAUDE.md or AGENTS.md", "add guard hooks", "protect .env from the agent", "how do I stop the agent reading secrets or force-pushing", "make the agent ask before deleting", "mirror rules to copilot", "log architecture decisions" or "add codex to this project" - even if they only mention one piece or only ask how.
---

# agent-scaffold

Generate the agent bootstrap for the repository in the current working directory, for any of five AI tools: Claude Code, Copilot CLI, Cursor CLI, Antigravity CLI (`agy`) and Codex CLI. `scripts/scaffold.js` does the deterministic work; you analyse the code and complete the content files. Nothing is overwritten: an existing target gets a `<name>.generated.<ext>` sibling unless the user passed `--force`.

## Setup

- `S="<SKILL_DIR>/scripts"`, where `SKILL_DIR` is the directory containing this SKILL.md. Every command is `node <script>`, the same on Windows and macOS.
- Arguments: which tools, `--force`, `--dry-run`. Pass them to every script call. `--fast` is for you, not the scripts: see "Fast path".
- Tools: any of `claude`, `copilot`, `cursor`, `agy`, `codex`, or `both` (Claude Code and Copilot, the default) or `all` (all five). Pass them as `--tools claude,cursor`. Below, `<tools>` is that list. When the user names a tool in words ("set this up for Codex"), use that one.
- Adding a tool later: run with only the new tool. The files already there stay. `AGENTS.md` gets a `.generated` sibling that names the old and new tools; tell the user which lines to take from it.
- Target = the current working directory. Everything is written into that folder, even when it sits inside a bigger git repository (`outerRepo` in detect is then set). In that case tell the user: start the tool from this folder, and GitHub.com features (Copilot code review, cloud agent) only read a `.github/` at the repository root.
- File formats are in `references/claude-code-formats.md`, `references/copilot-cli-formats.md` and `references/other-cli-formats.md` (Cursor, Antigravity, Codex). Read them only when you need to reason about a generated file; do not re-derive formats from memory.

## Questions only

If the user asks how to keep the agent away from secrets, force-push or deletes, or says "chat only" / "no files yet": read `references/guard-rules.md`, answer from it instead of generic advice, write nothing, then offer to run the scaffold (`--dry-run` first).

## Step 0 - Check the computer

```bash
node "$S/doctor.js" .
```

It checks Node.js (18+, and on PATH because the hooks run `node`), npm, git and its name and email, the AI tools (Codex on Windows must be 0.141 or newer to run the guard), Git Bash (Claude Code on Windows), the PowerShell script policy (Windows), the GitHub CLI and access to GitHub, on Windows, macOS, Linux and WSL. Each check has `status` (`ok`, `warn`, `fail`, `info`) and a `fix` written for this system.

- `ready: false`: show every `fail` with its `why` and `fix` and stop; the guard would not run on this computer. Do not install anything yourself.
- `warn`: one line each in the final report (for example: commits will fail until the git name and email are set). Continue.

## Step 1 - Detect

```bash
node "$S/scaffold.js" detect . --tools <tools>
```

The JSON gives `projectName`, `kind` (frontend | backend | fullstack | unknown), `skillModes` (per layer: `mirror`, `starter` or null), `layerSignals` (why each layer was detected: dependencies, manifests, source files, folder names), `packages[]`, `repoAllowlist`, `registryHost`, `defaultBranch`, `testCommand`, `quality` (`gates[]`, `tools[]`, `ci[]`), `envVarNames`, `docs[]`, `layers` (sample files per layer) and `targets[]` (`path`, `exists`, `writeTo`). A target with `appendOnly` (the decision log) is never rewritten. Always write a file to its `writeTo` path; it already applies the no-overwrite rule. A target with `mirrorOf` is a copy for another tool (`.github/`, `.cursor/rules/`, `.agents/`): never write it by hand, the `mirror` step generates it from the `mirrorOf` source.

- `--dry-run`: print the `targets` table (path, exists, writeTo) and stop.
- Layer skills follow the folder: frontend, backend or both, as `skillModes` says. Everything else (hooks, sub-agent, `AGENTS.md`, `CLAUDE.md`, rules, instructions) is the same for every folder.
- Every tool gets the same skills. The source is always `.claude/skills/<name>/`, also when Claude Code is not a target; Copilot reads a copy in `.github/skills/`, and Cursor, Antigravity and Codex share one in `.agents/skills/`.
- `skillModes.ask` is true (no frontend or backend signal found): ask once which layers the project has (frontend, backend, both, none). Otherwise do not ask; if the user names the layers themselves, their word wins over detection.

## Fast path

Use it when the user passed `--fast`, or when `skillModes.newProject` is true (no code to analyse yet). One call does everything the script can do, then skip to Step 7:

```bash
node "$S/scaffold.js" init . --tools <tools>
```

It installs the hooks and sub-agent, creates the decision log, copies the starters (add `--layers` when the user picked one), writes every content file as a filled draft and mirrors rules and skills into the folders the other tools read. Drafts keep their `<!-- agent-scaffold: ... -->` comments. In the report, say the rule files and skills are drafts and that running the scaffold again without `--fast` completes them.

A target marked `draft: true` in `targets` is one of those drafts: complete it in place at its `writeTo` path.

## Step 2 - Hooks, decision log and sub-agent

```bash
node "$S/scaffold.js" hooks  . --tools <tools>
node "$S/scaffold.js" adr    .
node "$S/scaffold.js" agents . --tools <tools>
```

`hooks` installs the three guard scripts in `.claude/hooks/` (with a small `package.json` so they also run in ES module projects), merges the deny/ask lists and hook wiring into `.claude/settings.json` (rules an older scaffold added that blocked setup are removed, the user's own rules stay), and wires the same guard for each other tool: `.github/hooks/agent-guard.json` (Copilot), `.cursor/hooks.json`, `.agents/hooks.json` (Antigravity), `.codex/hooks.json`. The last three are merged when the user has hooks of their own there. `agents` writes `git-reconciler` in each tool's format. All three print `{target, action, wroteTo}` lists; keep them for the report.

`adr` creates `docs/adr/decisions.md`, and `docs/` when the project has none. An existing `docs/` stays as it is; an ADR folder already in it (such as `docs/adrs/` or `docs/decisions/`) is used under its own name, and an existing log is never replaced, even with `--force`. The log holds one bullet of one sentence per decision; the `AGENTS.md` section "Architecture decisions" tells every tool when to add one. During the scaffold add a bullet only for a decision the user made in this conversation; do not fill it with guesses from the code.

## Step 3 - Analyse

Follow `references/analysis-checklist.md` (about 28 file reads). Never open files the guard would deny (`.env*`, keys, credentials); take variable names from `.env.example` and `envVarNames`.

## Step 4 - Rule files

For each of `tech-stack.md.tpl`, `design-notes.md.tpl`, `requirements.md.tpl`:

```bash
node "$S/scaffold.js" fill tech-stack.md.tpl . --tools <tools>
```

The output has the mechanical placeholders filled. Complete the rest from your analysis, delete every HTML comment, keep the caps stated in the template, and write to the `writeTo` path for `.claude/rules/<name>.md`. The copies for the other tools are made in Step 5, after the skills.

## Step 5 - Skills

`code-quality` for every repo:

```bash
node "$S/scaffold.js" fill code-quality.SKILL.md.tpl . --tools <tools>
```

Gates, tools and CI files arrive filled. Add the one-file variant and auto-fix command of each gate, the rules that matter from the lint, format and compiler configs, and the conventions and size limits you saw. Where the repo has none, write "none" or "not enforced".

Layer skills follow `skillModes`:

- `mirror` (the repo has code for that layer): fill `frontend-skills.SKILL.md.tpl` or `backend-skills.SKILL.md.tpl` the same way. Each recipe mirrors the existing structure: the real path convention, a snippet of at most 15 lines from an actual file, and the registration step.
- `starter` (no code yet): copy the bundled starter skill as is; do not edit it. Add `--layers frontend` or `--layers backend` when the user picked one.

```bash
node "$S/scaffold.js" starters .
```

Keep each skill you write under 200 lines, at the `writeTo` path for `.claude/skills/<name>/SKILL.md`.

Write every skill to the Agent Skills standard so all the tools load it: YAML frontmatter on line 1 with `name` (lowercase letters, digits, single hyphens, at most 64 characters, the same as its folder) and `description` (what it does and when to use it, at most 1024 characters), and no Claude-only keys. Copilot and VS Code skip a skill with a bad name without a warning.

Then, unless Claude Code is the only target, generate the copies for the other tools:

| Tool | Rule copies | Skill copies |
| --- | --- | --- |
| Copilot | `.github/instructions/*.instructions.md` | `.github/skills/<name>/` |
| Cursor | `.cursor/rules/*.mdc` | `.agents/skills/<name>/` |
| Antigravity | `.agents/rules/*.md` | `.agents/skills/<name>/` |
| Codex | none; `AGENTS.md` points to `.claude/rules/` | `.agents/skills/<name>/` |

The script writes the right frontmatter for each tool. A result with `problems` breaks the spec: fix the `.claude/skills` source and run it again.

```bash
node "$S/scaffold.js" mirror . --tools <tools>
```

Run it last, after every rule and skill is complete; run it again whenever one of them changes. The tools search their own folder before `.claude/skills/`, so a stale copy would win. A copy the user wrote by hand (no `Generated from` marker) is never overwritten: the copy goes to `.generated` siblings.

## Step 6 - Root files

```bash
node "$S/scaffold.js" fill AGENTS.md.tpl . --tools <tools>
node "$S/scaffold.js" fill CLAUDE.md.tpl . --tools <tools>
node "$S/scaffold.js" fill copilot-instructions.md.tpl . --tools <tools>
```

- `AGENTS.md`: complete the Project section (3-5 lines: what the system is, who uses it, the stack, sibling repos). The rest is filled. If the allowlist is still `<REPO_ALLOWLIST>` (no GitHub remote), leave it and tell the user.
- `CLAUDE.md` (Claude target) and `.github/copilot-instructions.md` (Copilot target): write as produced. Cursor, Antigravity and Codex read `AGENTS.md` and need no file of their own.

## Step 7 - Verify and report

```bash
node "$S/verify.js" .
node "$S/scaffold.js" report .
```

`verify.js` tests the installed guard, and for each tool set up here checks its hook wiring, its sub-agent and its copies of the rules and skills, and that every skill copy meets the Agent Skills spec (`scaffold.js validate .` runs that check alone), and lists pending `.generated` files. Fix any failure before reporting. Your final message must contain all five parts below; a short summary does not replace them, and every file is named by its path:

1. Every file in a table: path, action (written / generated / merged / unchanged), owner (the tool, or shared).
2. Pending merges: each `.generated` file and what to take from it (for `AGENTS.md` and `CLAUDE.md`: keep their content, add the rule imports, hooks, skills and sub-agents sections).
3. Placeholders left for them.
4. What to do once in each tool, or its guard stays off: "Turn the guard on" in `references/guard-rules.md`, only the tools set up here. For Codex this always includes `/hooks`.
5. How to check the guard: "Checking it after a scaffold run" in the same file.

## Rules

- Never write secret values anywhere; names only.
- Every snippet comes from a real file in this repo with its source path; never invent an API, gate, rule or limit.
- Mark anything not backed by docs as "(inferred from code)"; list contradictions under Open questions.
- ASCII only, no emojis, 2-space indentation.
- Do not commit or push. Add nothing under `docs/` except the activity log directory the hook needs and the decision log; never move, rename or edit the user's own files there.
