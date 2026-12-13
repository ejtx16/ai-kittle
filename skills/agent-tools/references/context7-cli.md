# Context7 CLI

Official docs: <https://context7.com/docs/clients/cli>. Read it when this page does not cover a case.

## What it is

AI models learn from old code, so they sometimes suggest functions a library has since renamed or removed. Context7 keeps current docs and code examples for many libraries. Its CLI, `ctx7`, fetches them in the terminal, so the agent can read the real docs for the version you use before it writes code.

- npm package and command: `ctx7`.
- Needs Node.js 22.13 or newer.
- Works without an account. Signing in (free) raises the rate limit.

## Check

```bash
ctx7 --version
ctx7 whoami
```

Agent skill present (CLI mode for Claude Code): `~/.claude/skills/find-docs/SKILL.md` and `~/.claude/rules/context7.md`, or the same paths under the project's `.claude/` after a `--project` setup.

## Install

1. The command. Either run it without installing:

   ```bash
   npx ctx7 --help
   ```

   or install it for the whole computer:

   ```bash
   npm install -g ctx7
   ctx7 --version
   ```

2. Sign in (optional, recommended). Opens the browser:

   ```bash
   ctx7 login
   ```

   No browser on this machine: `ctx7 login --no-browser`. Never paste an API key into the chat. If you must use a key, set it as the `CONTEXT7_API_KEY` environment variable in your own terminal.

3. Connect it to the agent:

   | Agent | Command | Writes |
   | --- | --- | --- |
   | Claude Code (this project) | `ctx7 setup --cli --claude --project` | `find-docs` skill and `context7` rule under `.claude/` |
   | Claude Code (all projects) | `ctx7 setup --cli --claude` | `~/.claude/skills/find-docs/SKILL.md`, `~/.claude/rules/context7.md` |
   | Copilot CLI | no setup command on the docs page | Nothing to write: the agent runs `ctx7` directly (see Try it) |

   `ctx7 setup` with no flags asks questions instead. `--mcp` sets up the Context7 MCP server instead of the CLI skill; this skill uses the CLI.

## Try it

Two steps: find the library ID, then ask a question about it.

```bash
ctx7 library react
ctx7 docs /reactjs/react.dev "How to clean up useEffect with async operations"
```

The ID looks like `/org/project`. `ctx7 docs react "hooks"` fails: `docs` needs the full ID.

One-step search across libraries:

```bash
ctx7 search "How to cache a server function" --library Next.js --library-version 15.4.0
```

Example prompt for the agent: *"Use ctx7 to look up the current Next.js docs for the app router, then add a new page."* In Copilot CLI, say "use ctx7" in the prompt, because there is no skill telling it to.

## Options worth knowing

| Option | Does |
| --- | --- |
| `--library <name or ID>` | Limit `search` to one library (repeat for more) |
| `--library-version <v>` | Docs for one version on `search`; `--tag <v>` does the same on `docs` |
| `--language <lang>` | Examples in one programming language |
| `--json` | Machine-readable output |

Turn off usage statistics: set `CTX7_TELEMETRY_DISABLED=1`.

## Remove

```bash
ctx7 remove
ctx7 logout
npm uninstall -g ctx7
```

## Stuck?

| Problem | Fix |
| --- | --- |
| `ctx7` "is not recognized" | Use `npx ctx7 ...`, or close and reopen the terminal after the global install. |
| Error about the Node version | Install Node.js LTS 22.13 or newer from <https://nodejs.org>, reopen the terminal. |
| "rate limit" message | `ctx7 login` |
| Behind a company proxy | Set `HTTPS_PROXY` in your terminal, then retry. |
