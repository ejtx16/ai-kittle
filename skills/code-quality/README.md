# code-quality

**In one sentence:** it checks your code before you commit, fixes the simple problems and tells you about the rest.

## How to start it

Start `claude` or `copilot` in your project folder and type:

```text
/ai-kittle:code-quality
```

Or ask: "Review my changes", "Is this ready to commit?", "Why is CI failing?"

| Type after it | Result |
| --- | --- |
| nothing | Checks only what you have not committed yet |
| `--all` | Checks the whole project |
| a file or folder, such as `src/api` | Checks only that part |
| `--no-fix` | Only reports. Changes nothing |

**First time?** Use `--no-fix` to see what it finds.

## What it does

1. **Runs your project's own checks:** lint, format, types, tests and build, whichever you have.
2. **Reviews your changes:** is it correct, is anything missing, did a secret slip in, is it tested, what else uses this code?
3. **Fixes the simple things,** such as formatting, an unused import or a missing check.
4. **Reports** what passed, what it fixed and what you need to decide.

## What it will not do

- Install new tools, commit or push.
- Skip a failing test, switch off a rule or loosen a setting to make a check pass.
- Change how the app behaves, or touch login, payment or migration code, without asking you.
- Guess. A check that needs a database or a password it does not have is reported as "not run".

## Good to know

- Set up the project with [agent-scaffold](../agent-scaffold/README.md) and this skill uses a version made for your project.
- **Cursor, Antigravity or Codex?** Run agent-scaffold first. It puts that version where those tools find it. Then ask in your own words.

## Words to know

- **Commit:** a saved snapshot of your code in git.
- **Lint:** a tool that looks for likely bugs and bad style.
- **CI:** checks that run by themselves on GitHub when you push.
