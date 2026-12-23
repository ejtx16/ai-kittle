#!/usr/bin/env node
/*
 * agent-scaffold activity-logger.js
 * Logger that runs after a tool call in Claude Code, Copilot CLI, Cursor CLI, Antigravity CLI and Codex CLI.
 * Appends one line per mutating tool call to docs/activity-log/<tool>-activity.md
 * so agent changes stay traceable next to git history.
 * Never blocks: any failure exits 0 silently.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const LABELS = { claude: 'Claude Code', copilot: 'Copilot CLI', cursor: 'Cursor CLI', agy: 'Antigravity CLI', codex: 'Codex CLI' };
const HOST = ['copilot', 'cursor', 'agy', 'codex'].find((h) => process.argv.includes('--' + h)) || '';
const MUTATING = /^(edit|write|delete|run_command|write_to_file|replace_file_content|multiedit|notebookedit|bash|powershell|shell|execute|create|create_file|edit_file|write_file|replace_string_in_file|insert_edit_into_file|apply_patch)$/i;
const READ_ONLY_CMD = /^(ls|dir|cat|type|head|tail|grep|rg|find|echo|pwd|which|where|node --check|node -e|git (status|log|diff|show|branch|remote|rev-parse|fetch)|gh (pr view|pr checks|auth status)|Get-Content|Get-ChildItem|Select-String|Test-Path)\b/i;

// Antigravity expects a JSON object from every hook; the other tools take silence.
function done() {
  if (HOST === 'agy') process.stdout.write('{}');
  process.exit(0);
}

function run(raw) {
  try {
    const p = JSON.parse(raw || '{}');
    const call = p.toolCall && typeof p.toolCall === 'object' ? p.toolCall : {};
    const cwd = p.cwd || (p.workspace_roots || p.workspacePaths || [])[0] || process.cwd();
    // Cursor also runs the hooks in .claude/settings.json: when it has its own wiring, that one writes the log.
    if (!HOST && p.cursor_version && fs.existsSync(path.join(cwd, '.cursor', 'hooks.json'))) done();
    const host = HOST || (p.cursor_version ? 'cursor' : p.toolName !== undefined && p.tool_name === undefined ? 'copilot' : 'claude');
    const tool = String(call.name || p.tool_name || p.toolName || '');
    if (!MUTATING.test(tool)) done();
    const input = call.args || p.tool_input || p.toolArgs || p.toolInput || {};
    const args = input && typeof input === 'object' ? input : {};

    let detail = String(args.file_path || args.filePath || args.path || args.Path || args.TargetFile || '').replace(/\\/g, '/');
    const patched = /^apply_?patch$/i.test(tool) ? String(args.command || args.patch || args.input || input).match(/^\*\*\* (Add|Update|Delete) File: .+$/gm) : null;
    if (patched) detail = patched.map((l) => l.replace(/^\*\*\* (Add|Update|Delete) File: /, '').trim()).join(', ').slice(0, 300);
    if (!detail) {
      detail = String(args.command || args.CommandLine || args.cmd || args.script || (typeof input === 'string' ? input : '')).replace(/\s+/g, ' ').slice(0, 160);
      if (READ_ONLY_CMD.test(detail)) done();
    }
    if (!detail || detail.includes('docs/activity-log/')) done();

    const logDir = path.join(cwd, 'docs', 'activity-log');
    const logFile = path.join(logDir, host + '-activity.md');
    const project = path.basename(cwd);

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const ts = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());

    if (!fs.existsSync(logFile)) {
      fs.mkdirSync(logDir, { recursive: true });
      fs.writeFileSync(
        logFile,
        '# ' + project + ' - ' + LABELS[host] + ' Activity Log\n\n' +
          'Auto-generated one line per mutating agent tool call\n' +
          '(hook: .claude/hooks/activity-logger.js).\n\n---\n\n'
      );
    }
    fs.appendFileSync(logFile, '- **' + ts + '** `' + tool + '` - ' + detail + '\n');
  } catch (e) {
    // Never interfere with the session.
  }
  done();
}

let raw = '';
const timer = setTimeout(done, 3000);
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => { clearTimeout(timer); run(raw); });
process.stdin.on('error', done);
