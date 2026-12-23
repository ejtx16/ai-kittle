# verify-setup

**In one sentence:** it tests that everything this plugin set up really works, and tells you how to fix what does not.

## How to start it

| You want to | Type | Or ask |
| --- | --- | --- |
| Test everything | `/ai-kittle:verify-setup` | "Is my setup working?" |
| Test only the helpers | `/ai-kittle:verify-setup tools` | "Test my agent tools." |
| Test only this project | `/ai-kittle:verify-setup scaffold` | "Is the guard working in this project?" |

It changes nothing until you say yes to a fix.

## What it tests

| Part | How |
| --- | --- |
| **Your computer** | Looks for Node.js, npm, git and your AI tools |
| **Playwright CLI** | Opens a small test page in a real browser |
| **Context7 CLI** | Looks up a library |
| **Caveman** | Finds the AI tools that have it on |
| **Skills** | Checks that each AI tool can find the Playwright and Context7 skills |
| **This project** | Tries about 150 sample commands on the guard, checks the files of each AI tool, and looks for notes that are still drafts |

## Reading the result

| Result | Meaning |
| --- | --- |
| ok | It works |
| warn | It works, but something is missing |
| fail | It is broken. The report gives the fix |
| info | Not set up. That is fine if you do not need it |

## What it cannot see

It tests the guard script directly, not the AI session you have open. To be sure your session uses the guard:

- **Claude Code:** type `/hooks` and look for `PreToolUse`.
- **Codex:** type `/hooks`. The hooks must be approved, or the guard is off.
- **Copilot, Cursor, Antigravity:** restart the tool in this folder.
