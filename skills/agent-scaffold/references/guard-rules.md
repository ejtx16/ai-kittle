# What the guard does

Use this to answer "how do I keep the agent away from X" questions and to describe the hooks after a scaffold run.

- Guard hook: `.claude/hooks/guard.js` runs before every tool call in Claude Code, Copilot CLI, Cursor CLI, Antigravity CLI and Codex CLI, with the same rules, and answers deny, ask or allow.
Policy: block what destroys work or leaks secrets, flag what is risky, let everyday work and new-repo setup run.

- Deny, secrets: reading, printing or overwriting an existing `.env` / `.env.*`, keys (`.pem`, `.key`, `id_rsa`, `~/.ssh`, `~/.aws`), `secrets/`, credential files, an `.npmrc` that holds a token; dumping the environment or printing a secret variable (`printenv`, `env`, `Get-ChildItem env:`, `echo $API_KEY`, `console.log(process.env)`, `gh auth token`); writing a real API key, token, private key or connection string with a password for a real host, into a file or a command; staging a secret file (`git add .env`, or `git add -A` / `git add .` while a secret file is not ignored).
- Deny, destructive: `git push --force` / `-f` / `+ref` / `--force-with-lease` / `--mirror` / `--delete`, `git reset --hard`, `git clean -f`, `git checkout .` / `git restore .`, `git switch --discard-changes`, `git branch -D`, `git stash drop|clear`, history rewrites, `--no-verify`; recursive deletes (`rm -rf`, `Remove-Item -Recurse`, `rd /s`, `rimraf`) of anything but build output; deleting important files (`package.json`, `tsconfig*.json`, `docker-compose*`, `README`, `LICENSE`, `.gitignore`, `.git`, migrations, `*.db`, `.env`); disk wipes, database drops, `DELETE` without `WHERE`, unfiltered `deleteMany({})`, `FLUSHALL`, `terraform destroy`.
- Ask: single-file deletes, discarding one file's changes (`git checkout -- f`, `git restore f`), `git rm`, `git tag -d`, credential-like literals in code (`password: 'S3cret!'`), mass database writes, dev database resets (`prisma migrate reset`, `--accept-data-loss`), `kubectl delete`.
- Allowed: package installs and removals (npm, pnpm, yarn, bun, pip), project generators (`create-next-app`, `pnpm create vite`), `git init` / `add` / `commit` / `push` / `branch -d` / `branch -M`, creating and editing any file without real secrets (the agent's own hook and settings files included), `.env.example` and other templates, a new `.env` copied from a template or written with sample values, appending to `.env`, loading it (`node --env-file=.env`, `docker compose --env-file .env`), `git rm --cached .env`, deleting build output and caches (`node_modules`, `dist`, `build`, `.next`, `coverage`, lockfiles), database shells for non-destructive work.
- Sample values pass the secret scan: placeholders (`changeme`, `your-api-key`, `<password>`, `${VAR}`, `xxxx`), documented example keys (`AKIAIOSFODNN7EXAMPLE`), and connection strings to local hosts (`localhost`, `127.0.0.1`, a docker service name such as `db`).
- Claude Code: `permissions` in `.claude/settings.json` holds only the unconditional rules (secret reads, force push, reset --hard, clean -f, branch -D, disk wipes); everything with exceptions is decided by `guard.js` on `PreToolUse`, with `UserPromptSubmit` and `PostToolUse` hooks beside it. Re-running the scaffold removes rules older versions added that blocked setup (`Write(.env)`, `Read(**/.env.*)`, `rm -rf`, `git add -A`, ...).
- Copilot CLI: `.github/hooks/agent-guard.json` runs the same `guard.js` on `preToolUse`. Copilot has no repo-level deny list, so for hard enforcement also launch with `--deny-tool` flags, for example `copilot --deny-tool "shell(git push --force*)" --deny-tool "shell(git reset --hard*)" --deny-tool "shell(git clean -f*)"`.
- Cursor CLI (`.cursor/hooks.json`), Antigravity CLI (`.agents/hooks.json`) and Codex CLI (`.codex/hooks.json`) run the same `guard.js`. They have no deny list from the scaffold, so the hook is the only layer there.
- "Ask" needs a tool that can show a prompt from a hook. Codex cannot, and Cursor can only for shell and MCP calls. There the guard blocks the call instead and tells the agent to come back to the user. Antigravity in print mode (`-p`) denies an "ask" by itself.
- Limits: a hook is a strong guard, not a sandbox; also keep real production secrets out of the working tree and turn on branch protection on the remote.

## Turn the guard on

Restart the tool in the folder that was scaffolded, then:

| Tool | Do this once |
| --- | --- |
| Claude Code | Nothing more |
| Copilot CLI | Nothing more |
| Cursor CLI | Say yes when it asks to trust the workspace |
| Antigravity CLI | Nothing more; `/hooks` lists the guard |
| Codex CLI | Say yes when it asks to trust the folder, then type `/hooks` and approve the hooks. Until then Codex skips them without a warning. Approve again after the hooks change. On Windows, Codex must be 0.141 or newer |

## Checking it after a scaffold run

- Restart the CLI in the folder that was scaffolded.
- Claude Code: `/hooks` shows PreToolUse, UserPromptSubmit, PostToolUse; `/agents` shows git-reconciler; asking to read `.env` is denied, `rm somefile` prompts, and `rm -rf node_modules` or `npm install` runs without a prompt.
- Copilot CLI: start from that same folder, ask it to `git push --force` and confirm the hook denies. If it does not (upstream issues #2540 / #3874), use the `--deny-tool` flags listed in `.github/copilot-instructions.md`.
- Cursor, Antigravity and Codex: ask it to run `git push --force` in a repository with no remote and confirm the guard blocks it. In Codex, `/hooks` must show the hooks as approved.
- `.claude/hooks/package.json` keeps the hook scripts running in a project with `"type": "module"` (every new Vite app). Without it node stops with an error and the guard allows everything.
- Hooks run through `node`: no exec bit or shell needed, Windows, macOS and Linux behave the same. `node` must be on PATH; `scripts/doctor.js` checks that (and Git Bash, which Claude Code needs on Windows).
- The guard's own test set: `node <SKILL_DIR>/scripts/verify.js --self` runs about 150 allow, ask and deny cases in a temporary repository.

## Updating the guard in a project

The guard is copied into each project, so a plugin update does not change it by itself. After updating the plugin and restarting the tool, the update skill's refresh step (`/ai-kittle:update refresh`) replaces the hook scripts the scaffold wrote, merges the new rules into `.claude/settings.json` (removing older rules that blocked setup, keeping the user's own), updates the hook wiring of every other tool set up there and renews their copies of the rules and skills. A hook script the user rewrote is kept; the new version is saved beside it as `.generated`.
