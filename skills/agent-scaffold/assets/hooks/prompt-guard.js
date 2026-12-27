#!/usr/bin/env node
/*
 * agent-scaffold prompt-guard.js
 * Injects a short rules reminder into the agent context.
 *   Claude Code:  UserPromptSubmit hook, plain stdout becomes context on every prompt.
 *   Copilot CLI:  sessionStart hook, {"additionalContext"} once per session
 *                 (userPromptSubmitted command hooks cannot add context by spec).
 *   Cursor CLI:   sessionStart hook, {"additional_context"} once per session.
 *   Antigravity:  SessionStart hook, {"injectSteps"} once per conversation.
 *   Codex CLI:    SessionStart hook, plain stdout becomes context.
 * Never fails: any error exits 0.
 */
'use strict';

const HOST = ['copilot', 'cursor', 'agy', 'codex'].find((h) => process.argv.includes('--' + h)) || '';

const REMINDER = [
  'AGENT GUARD ACTIVE (agent-scaffold hooks).',
  '- Secrets: never read, print or overwrite .env*, keys, tokens or secret env vars, and never write a real key or credentialed connection string; the guard denies them. Use .env.example for the shape and sample values (changeme, <your-api-key>, localhost) in new files.',
  '- Git: no force push, reset --hard, clean -f, discarding all changes, branch -D, stash drop or --no-verify; the guard denies them. Do not push unless asked.',
  '- Deletes: build output (node_modules, dist, .next, lockfiles) is fine; other recursive deletes and important files (package.json, configs, .git, migrations, .env) are denied; single files need the user\'s OK.',
  '- Allowed without asking: package installs, project setup, creating and editing files without secrets.',
  '- Architectural decision made (framework, database, auth, API style, structure, hosting, major dependency): add one dated one-sentence bullet to the decision log, docs/adr/decisions.md unless AGENTS.md names another.',
  '- Follow AGENTS.md rules. Run major changes by the user first. Log significant changes in the activity log.',
].join('\n');

function finish(raw) {
  let host = HOST;
  try {
    const p = JSON.parse(raw || '{}');
    if (!host && p && p.hook_event_name === undefined && (p.sessionId !== undefined || p.toolName !== undefined)) host = 'copilot';
  } catch (e) {
    // Ignore malformed input; the default output still helps.
  }
  if (host === 'copilot') {
    process.stdout.write(JSON.stringify({ additionalContext: REMINDER }));
  } else if (host === 'cursor') {
    process.stdout.write(JSON.stringify({ additional_context: REMINDER }));
  } else if (host === 'agy') {
    process.stdout.write(JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: REMINDER } }] }));
  } else {
    process.stdout.write(REMINDER + '\n');
  }
  process.exit(0);
}

let raw = '';
const timer = setTimeout(() => finish(raw), 2000);
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => { clearTimeout(timer); finish(raw); });
process.stdin.on('error', () => finish(raw));
