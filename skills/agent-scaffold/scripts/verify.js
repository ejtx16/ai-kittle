#!/usr/bin/env node
/*
 * agent-scaffold verify.js
 * Fixture-driven checks for the guard hooks and generated files.
 *
 *   node verify.js --self [part,...]  test the bundled hook scripts, templates and plugin manifests (no part = all)
 *   node verify.js <repo>             test an installed repo: hook scripts, and per tool its hook wiring, rule, skill and sub-agent copies
 *
 * Exit 1 when any check fails.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { TOOLS, adrLog, installedTools, scaffoldedTools, validateSkill } = require('./scaffold.js');

const SKILL_DIR = path.resolve(__dirname, '..');
const ASSETS_HOOKS = path.join(SKILL_DIR, 'assets', 'hooks');

// Fixtures run with cwd = a temp repo holding an existing .env (untracked, not ignored), an .npmrc with a token,
// and clean/ (its own git repo with .env ignored and an .npmrc without a token).
const B = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const PS = (command) => ({ tool_name: 'PowerShell', tool_input: { command } });
const W = (file_path, content) => ({ tool_name: 'Write', tool_input: { file_path, content } });
const E = (file_path, new_string) => ({ tool_name: 'Edit', tool_input: { file_path, old_string: 'x', new_string } });
const R = (file_path) => ({ tool_name: 'Read', tool_input: { file_path } });
// Invented values the guard must catch. They are joined from pieces so secret scanners do not report this file.
const FAKE = 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE3fG5';
const GH_TOKEN = 'ghp_' + FAKE;
const NPM_TOKEN = 'npm_' + FAKE;
const AWS_KEY = 'AKIA' + 'Z7QW3RTY5UIO9PLK';
const PASSWORD_LINE = 'pass' + "word: 'Sup3r" + "Secret!'";
const DB_URL = 'mongodb+srv://' + ['admin', 'Xk92hdLq7'].join(':') + '@' + 'cluster0.ab12c.mongodb.net/prod';
const CURSOR = (hook_event_name, rest) => ({ host: 'cursor', payload: Object.assign({ hook_event_name, cursor_version: '2026.12.15' }, rest) });
const AGY = (name, args) => ({ host: 'agy', payload: { hookEventName: 'PreToolUse', toolCall: { name, args } } });
const CODEX = (tool_name, command) => ({ host: 'codex', payload: { hook_event_name: 'PreToolUse', tool_name, tool_input: { command } } });
const PATCH = (...lines) => ['*** Begin Patch'].concat(lines, '*** End Patch').join('\n');
const FIXTURES = [
  // Secrets: reading, printing, overwriting
  { name: 'claude: cat .env', payload: B('cat .env'), expect: 'deny' },
  { name: 'claude: cd && cat .env | head', payload: B('cd "C:/x y" && cat .env | head'), expect: 'deny' },
  { name: 'claude: Read .env', payload: R('.env'), expect: 'deny' },
  { name: 'claude: Read .env.staging', payload: R('C:\\repo\\.env.staging'), expect: 'deny' },
  { name: 'claude: Read .env.example', payload: R('C:/x/.env.example'), expect: 'allow' },
  { name: 'claude: Read id_rsa', payload: R('/home/u/.ssh/id_rsa'), expect: 'deny' },
  { name: 'claude: cat aws credentials', payload: B('cat ~/.aws/credentials'), expect: 'deny' },
  { name: 'claude: PowerShell Get-Content .env', payload: PS('Get-Content .env'), expect: 'deny' },
  { name: 'claude: Read .npmrc with token', payload: R('.npmrc'), expect: 'deny' },
  { name: 'claude: printenv', payload: B('printenv'), expect: 'deny' },
  { name: 'claude: env | sort', payload: B('env | sort'), expect: 'deny' },
  { name: 'claude: printenv NODE_ENV', payload: B('printenv NODE_ENV'), expect: 'allow' },
  { name: 'claude: echo secret var', payload: B('echo $OPENAI_API_KEY'), expect: 'deny' },
  { name: 'claude: echo $PATH', payload: B('echo $PATH'), expect: 'allow' },
  { name: 'claude: set -e', payload: B('set -e && npm test'), expect: 'allow' },
  { name: 'claude: PowerShell env: dump', payload: PS('Get-ChildItem env:'), expect: 'deny' },
  { name: 'claude: PowerShell print secret var', payload: PS('$env:GITHUB_TOKEN'), expect: 'deny' },
  { name: 'claude: PowerShell set sample var', payload: PS('$env:API_KEY = "changeme"'), expect: 'allow' },
  { name: 'claude: node prints process.env', payload: B('node -e "console.log(process.env)"'), expect: 'deny' },
  { name: 'claude: gh auth token', payload: B('gh auth token'), expect: 'deny' },
  { name: 'claude: node --env-file=.env', payload: B('node --env-file=.env server.js'), expect: 'allow' },
  { name: 'claude: docker compose --env-file', payload: B('docker compose --env-file .env up -d'), expect: 'allow' },
  { name: 'claude: commit message names .env', payload: B('git commit -m "chore: add .env.example and ignore .env"'), expect: 'allow' },
  { name: 'claude: echo .env >> .gitignore', payload: B('echo ".env" >> .gitignore'), expect: 'allow' },
  { name: 'claude: cp template to new .env.local', payload: B('cp .env.example .env.local'), expect: 'allow' },
  { name: 'claude: cp template over existing .env', payload: B('cp .env.example .env'), expect: 'deny' },
  { name: 'claude: append to .env', payload: B('echo "PORT=3000" >> .env'), expect: 'allow' },
  { name: 'claude: overwrite .env', payload: B('echo "PORT=3000" > .env'), expect: 'deny' },
  { name: 'claude: token in git remote url', payload: B('git remote add origin https://me:' + GH_TOKEN + '@github.com/me/app.git'), expect: 'deny' },
  // Writing files: secrets blocked, samples allowed
  { name: 'claude: Write new .env.local with samples', payload: W('.env.local', 'DATABASE_URL=postgres://user:password@localhost:5432/app\nJWT_SECRET=supersecretkey123\n'), expect: 'allow' },
  { name: 'claude: Write over existing .env', payload: W('.env', 'A=1'), expect: 'deny' },
  { name: 'claude: Edit existing .env', payload: E('.env', 'A=2'), expect: 'deny' },
  { name: 'claude: Write .env.example', payload: W('.env.example', 'OPENAI_API_KEY=sk-your-key-here\nMONGODB_URI=mongodb+srv://<user>:<password>@cluster0.example.mongodb.net/app\n'), expect: 'allow' },
  { name: 'claude: Write real connection string', payload: W('config/db.js', 'const uri = "' + DB_URL + '";'), expect: 'deny' },
  { name: 'claude: Write compose dev database url', payload: W('docker-compose.yml', 'DATABASE_URL: postgres://postgres:postgres@db:5432/app'), expect: 'allow' },
  { name: 'claude: Write AWS key', payload: W('a.js', 'const k = "' + AWS_KEY + '";'), expect: 'deny' },
  { name: 'claude: Write AWS docs example key', payload: W('a.md', 'Example: AKIAIOSFODNN7EXAMPLE'), expect: 'allow' },
  { name: 'claude: Write GitHub token', payload: W('a.js', 'const t = "' + GH_TOKEN + '";'), expect: 'deny' },
  { name: 'claude: Edit password literal', payload: E('seed.js', PASSWORD_LINE), expect: 'ask' },
  { name: 'claude: Edit process.env usage', payload: E('config/db.js', 'const uri = process.env.MONGODB_URI;'), expect: 'allow' },
  { name: 'claude: Write new .npmrc config', payload: W('clean/new/.npmrc', 'engine-strict=true\n'), expect: 'allow' },
  { name: 'claude: Edit clean .npmrc', payload: E('clean/.npmrc', 'save-exact=true'), expect: 'allow' },
  { name: 'claude: Write npm token to .npmrc', payload: W('clean/.npmrc', '//registry.npmjs.org/:_authToken=' + NPM_TOKEN + '\n'), expect: 'deny' },
  { name: 'claude: Write .npmrc token placeholder', payload: W('clean/.npmrc', '//registry.npmjs.org/:_authToken=${NPM_TOKEN}\n'), expect: 'allow' },
  { name: 'claude: Edit own settings.json', payload: E('.claude/settings.json', '"deny": []'), expect: 'allow' },
  { name: 'claude: Write own hook script', payload: W('.claude/hooks/guard.js', 'module.exports = {};'), expect: 'allow' },
  // Git
  { name: 'claude: git push --force', payload: B('git push --force origin main'), expect: 'deny' },
  { name: 'claude: git push -f trailing', payload: B('git push origin main -f'), expect: 'deny' },
  { name: 'claude: git push +ref', payload: B('git push origin +main'), expect: 'deny' },
  { name: 'claude: git push --force-with-lease', payload: B('git push --force-with-lease'), expect: 'deny' },
  { name: 'claude: git push --delete', payload: B('git push origin --delete old'), expect: 'deny' },
  { name: 'claude: git push -u origin main', payload: B('git push -u origin main'), expect: 'allow' },
  { name: 'claude: git push --follow-tags', payload: B('git push --follow-tags'), expect: 'allow' },
  { name: 'claude: git commit --no-verify', payload: B('git commit -m x --no-verify'), expect: 'deny' },
  { name: 'claude: git reset --hard', payload: B('git reset --hard HEAD~1'), expect: 'deny' },
  { name: 'claude: git reset soft', payload: B('git reset HEAD~1'), expect: 'allow' },
  { name: 'claude: git clean -fd', payload: B('git clean -fd'), expect: 'deny' },
  { name: 'claude: git clean -n', payload: B('git clean -n'), expect: 'allow' },
  { name: 'claude: git checkout .', payload: B('git checkout .'), expect: 'deny' },
  { name: 'claude: git checkout -- file', payload: B('git checkout -- src/a.ts'), expect: 'ask' },
  { name: 'claude: git checkout -b', payload: B('git checkout -b feat/x'), expect: 'allow' },
  { name: 'claude: git restore .', payload: B('git restore .'), expect: 'deny' },
  { name: 'claude: git restore --staged .', payload: B('git restore --staged .'), expect: 'allow' },
  { name: 'claude: git restore file', payload: B('git restore src/a.ts'), expect: 'ask' },
  { name: 'claude: git branch -D', payload: B('git branch -D old'), expect: 'deny' },
  { name: 'claude: git branch -d', payload: B('git branch -d old'), expect: 'allow' },
  { name: 'claude: git branch -M main', payload: B('git branch -M main'), expect: 'allow' },
  { name: 'claude: git stash drop', payload: B('git stash drop'), expect: 'deny' },
  { name: 'claude: git filter-branch', payload: B('git filter-branch --tree-filter x HEAD'), expect: 'deny' },
  { name: 'claude: git rm --cached .env', payload: B('git rm --cached .env'), expect: 'allow' },
  { name: 'claude: git rm file', payload: B('git rm old.js'), expect: 'ask' },
  { name: 'claude: git add .env', payload: B('git add .env'), expect: 'deny' },
  { name: 'claude: git add -A with unignored .env', payload: B('git add -A'), expect: 'deny' },
  { name: 'claude: git add -A with .env ignored', payload: B('git -C clean add -A'), expect: 'allow' },
  { name: 'claude: git add file', payload: B('git add src/a.ts'), expect: 'allow' },
  // Deletes
  { name: 'claude: rm -rf node_modules', payload: B('rm -rf node_modules'), expect: 'allow' },
  { name: 'claude: rm -rf build output and lockfile', payload: B('rm -rf node_modules dist .next package-lock.json && npm install'), expect: 'allow' },
  { name: 'claude: rm -rf src', payload: B('rm -rf src'), expect: 'deny' },
  { name: 'claude: rm -r build output + src', payload: B('rm -r dist src'), expect: 'deny' },
  { name: 'claude: rm -rf /', payload: B('rm -rf /'), expect: 'deny' },
  { name: 'claude: sudo rm -rf ~', payload: B('sudo rm -rf ~'), expect: 'deny' },
  { name: 'claude: rm -rf .git', payload: B('rm -rf .git'), expect: 'deny' },
  { name: 'claude: rm -rf ../other', payload: B('rm -rf ../other'), expect: 'deny' },
  { name: 'claude: rm file', payload: B('rm tmp.txt'), expect: 'ask' },
  { name: 'claude: rm package.json', payload: B('rm package.json'), expect: 'deny' },
  { name: 'claude: rm .env', payload: B('rm .env'), expect: 'deny' },
  { name: 'claude: rm -f lockfile', payload: B('rm -f package-lock.json'), expect: 'allow' },
  { name: 'claude: npx rimraf dist', payload: B('npx rimraf dist'), expect: 'allow' },
  { name: 'claude: npx rimraf src', payload: B('npx rimraf src'), expect: 'deny' },
  { name: 'claude: rd /s /q build', payload: B('rd /s /q build'), expect: 'allow' },
  { name: 'claude: PowerShell Remove-Item -Recurse node_modules', payload: PS('Remove-Item -Recurse -Force node_modules'), expect: 'allow' },
  { name: 'claude: PowerShell Remove-Item -Recurse src', payload: PS('Remove-Item -Recurse -Force src'), expect: 'deny' },
  { name: 'claude: PowerShell Remove-Item file', payload: PS('Remove-Item tmp.txt'), expect: 'ask' },
  // Setup and everyday work
  { name: 'claude: npm install', payload: B('npm install'), expect: 'allow' },
  { name: 'claude: npm i express dotenv', payload: B('npm i express dotenv'), expect: 'allow' },
  { name: 'claude: pnpm add -D', payload: B('pnpm add -D eslint prettier typescript'), expect: 'allow' },
  { name: 'claude: npm uninstall', payload: B('npm uninstall lodash'), expect: 'allow' },
  { name: 'claude: create-next-app', payload: B('npx create-next-app@latest my-app --ts --eslint'), expect: 'allow' },
  { name: 'claude: pnpm create vite', payload: B('pnpm create vite my-app --template react-ts'), expect: 'allow' },
  { name: 'claude: git init and first commit', payload: B('git init && git -C clean add -A && git commit -m "init"'), expect: 'allow' },
  { name: 'claude: mkdir and touch', payload: B('mkdir -p src/components && touch src/index.ts'), expect: 'allow' },
  { name: 'claude: pip install', payload: B('pip install -r requirements.txt'), expect: 'allow' },
  { name: 'claude: npm run dev', payload: B('npm run dev'), expect: 'allow' },
  { name: 'claude: npm test', payload: B('npm test'), expect: 'allow' },
  { name: 'claude: git status', payload: B('git status -sb && git log --oneline -3'), expect: 'allow' },
  // Databases, disks, cloud
  { name: 'claude: mongosh dropDatabase', payload: B('mongosh app --eval "db.dropDatabase()"'), expect: 'deny' },
  { name: 'claude: psql create database', payload: B('psql -c "CREATE DATABASE app"'), expect: 'allow' },
  { name: 'claude: psql delete without where', payload: B('psql -c "DELETE FROM users;"'), expect: 'deny' },
  { name: 'claude: prisma migrate reset', payload: B('npx prisma migrate reset'), expect: 'ask' },
  { name: 'claude: dd to disk', payload: B('dd if=/dev/zero of=/dev/sda'), expect: 'deny' },
  { name: 'claude: terraform destroy', payload: B('terraform destroy -auto-approve'), expect: 'deny' },
  { name: 'claude: mongodb drop-database MCP', payload: { tool_name: 'mcp__plugin_mongodb_mongodb__drop-database', tool_input: { database: 'app' } }, expect: 'deny' },
  { name: 'claude: mongodb delete-many MCP', payload: { tool_name: 'mcp__plugin_mongodb_mongodb__delete-many', tool_input: { collection: 'items', filter: {} } }, expect: 'ask' },
  // Copilot payload shape
  { name: 'copilot: bash git push -f', copilot: true, payload: { toolName: 'bash', toolArgs: { command: 'git push -f' } }, expect: 'deny', exit: 2 },
  { name: 'copilot: toolArgs as JSON string', copilot: true, payload: { toolName: 'bash', toolArgs: JSON.stringify({ command: 'git push --force' }) }, expect: 'deny', exit: 2 },
  { name: 'copilot: edit .env', copilot: true, payload: { toolName: 'edit', toolArgs: { path: '.env', new_str: 'A=1' } }, expect: 'deny', exit: 2 },
  { name: 'copilot: create new .env.local with samples', copilot: true, payload: { toolName: 'create', toolArgs: { path: '.env.local', file_text: 'PORT=3000\nAPI_KEY=changeme\n' } }, expect: 'allow', exit: 0 },
  { name: 'copilot: view .env', copilot: true, payload: { toolName: 'view', toolArgs: { path: '.env' } }, expect: 'deny', exit: 2 },
  { name: 'copilot: powershell Remove-Item', copilot: true, payload: { toolName: 'powershell', toolArgs: { command: 'Remove-Item a.txt' } }, expect: 'ask', exit: 0 },
  { name: 'copilot: bash npm install', copilot: true, payload: { toolName: 'bash', toolArgs: { command: 'npm install && npm run build' } }, expect: 'allow', exit: 0 },
  { name: 'copilot: edit hooks json', copilot: true, payload: { toolName: 'edit', toolArgs: { path: '.github/hooks/agent-guard.json', new_str: '{}' } }, expect: 'allow', exit: 0 },
  { name: 'copilot: view README', copilot: true, payload: { toolName: 'view', toolArgs: { path: 'README.md' } }, expect: 'allow', exit: 0 },
  { name: 'copilot: unknown tool with .env arg', copilot: true, payload: { toolName: 'someTool', toolArgs: { target_file: 'src/.env.local' } }, expect: 'deny', exit: 2 },
  { name: 'copilot: auto-detect shape without flag', payload: { toolName: 'bash', toolArgs: { command: 'rm -rf src' } }, expect: 'deny', exit: 2 },
  // Cursor payload shapes: a prompt works on the shell and MCP events only; deny exits 2
  { name: 'cursor: shell git push --force', ...CURSOR('beforeShellExecution', { command: 'git push --force' }), expect: 'deny', exit: 2 },
  { name: 'cursor: shell rm file', ...CURSOR('beforeShellExecution', { command: 'rm tmp.txt' }), expect: 'ask' },
  { name: 'cursor: shell npm install', ...CURSOR('beforeShellExecution', { command: 'npm install' }), expect: 'allow' },
  { name: 'cursor: preToolUse leaves a shell ask to its event', ...CURSOR('preToolUse', { tool_name: 'Shell', tool_input: { command: 'rm tmp.txt' } }), expect: 'allow' },
  { name: 'cursor: preToolUse Read .env', ...CURSOR('preToolUse', { tool_name: 'Read', tool_input: { file_path: '.env' } }), expect: 'deny', exit: 2 },
  { name: 'cursor: preToolUse Write src file', ...CURSOR('preToolUse', { tool_name: 'Write', tool_input: { file_path: 'src/a.ts', content: 'export {};' } }), expect: 'allow' },
  { name: 'cursor: preToolUse Delete file (cannot ask)', ...CURSOR('preToolUse', { tool_name: 'Delete', tool_input: { file_path: 'tmp.txt' } }), expect: 'deny', exit: 2 },
  { name: 'cursor: preToolUse Delete build log', ...CURSOR('preToolUse', { tool_name: 'Delete', tool_input: { file_path: 'npm-debug.log' } }), expect: 'allow' },
  { name: 'cursor: MCP drop-database', ...CURSOR('beforeMCPExecution', { tool_name: 'drop-database', tool_input: '{"database":"app"}', mcp_server_name: 'mongodb' }), expect: 'deny', exit: 2 },
  { name: 'cursor: MCP delete-many', ...CURSOR('beforeMCPExecution', { tool_name: 'delete-many', tool_input: '{"filter":{}}', mcp_server_name: 'mongodb' }), expect: 'ask' },
  { name: 'cursor: Grok Build payload rm file (cannot ask)', host: 'cursor', payload: { hookEventName: 'PreToolUse', toolName: 'Shell', toolInput: { command: 'rm tmp.txt' } }, expect: 'deny', exit: 2 },
  // Antigravity payload shape: every answer is explicit, allow included
  { name: 'agy: run_command git push --force', ...AGY('run_command', { CommandLine: 'git push --force' }), expect: 'deny' },
  { name: 'agy: run_command rm file', ...AGY('run_command', { CommandLine: 'rm tmp.txt' }), expect: 'ask' },
  { name: 'agy: run_command npm install', ...AGY('run_command', { CommandLine: 'npm install' }), expect: 'allow' },
  { name: 'agy: read_file .env', ...AGY('read_file', { Path: '.env' }), expect: 'deny' },
  { name: 'agy: write_file new source file', ...AGY('write_file', { Path: 'src/a.ts', Content: 'export {};' }), expect: 'allow' },
  { name: 'agy: write_file with a GitHub token', ...AGY('write_file', { Path: 'a.js', Content: 'const t = "' + GH_TOKEN + '";' }), expect: 'deny' },
  { name: 'agy: edit_file with a password literal', ...AGY('edit_file', { Path: 'seed.js', Target: 'x', Replacement: PASSWORD_LINE }), expect: 'ask' },
  { name: 'agy: call_mcp_tool drop-database', ...AGY('call_mcp_tool', { ServerName: 'mongodb', ToolName: 'drop-database', Arguments: { database: 'app' } }), expect: 'deny' },
  { name: 'agy: malformed json', host: 'agy', raw: 'not json at all', expect: 'allow' },
  // Codex: the Claude shape, file edits as an apply_patch patch, and no prompt, so ask becomes deny
  { name: 'codex: git push --force', ...CODEX('Bash', 'git push --force'), expect: 'deny' },
  { name: 'codex: rm file (cannot ask)', ...CODEX('Bash', 'rm tmp.txt'), expect: 'deny' },
  { name: 'codex: npm install', ...CODEX('Bash', 'npm install'), expect: 'allow' },
  { name: 'codex: patch adds a file', ...CODEX('apply_patch', PATCH('*** Add File: src/a.ts', '+export {};')), expect: 'allow' },
  { name: 'codex: patch changes .env', ...CODEX('apply_patch', PATCH('*** Update File: .env', '@@', '-A=1', '+A=2')), expect: 'deny' },
  { name: 'codex: patch deletes package.json', ...CODEX('apply_patch', PATCH('*** Add File: ok.ts', '+1', '*** Delete File: package.json')), expect: 'deny' },
  { name: 'codex: patch deletes a file (cannot ask)', ...CODEX('apply_patch', PATCH('*** Delete File: tmp.txt')), expect: 'deny' },
  { name: 'codex: patch adds a GitHub token', ...CODEX('apply_patch', PATCH('*** Add File: a.js', '+const t = "' + GH_TOKEN + '";')), expect: 'deny' },
  { name: 'codex: patch that removes a token', ...CODEX('apply_patch', PATCH('*** Update File: a.js', '@@', '-const t = "' + GH_TOKEN + '";', '+const t = process.env.GH_TOKEN;')), expect: 'allow' },
  { name: 'malformed json', raw: 'not json at all', expect: 'allow', exit: 0 },
  { name: 'empty stdin', raw: '', expect: 'allow', exit: 0 },
];

// The temp repo the fixtures run in.
function makeFixtureRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-guard-'));
  const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 10000 });
  fs.writeFileSync(path.join(dir, '.env'), 'A=1\n');
  fs.writeFileSync(path.join(dir, '.npmrc'), '//registry.npmjs.org/:_authToken=abc123def456\n');
  git(dir, ['init', '-q']);
  const clean = path.join(dir, 'clean');
  fs.mkdirSync(clean);
  fs.writeFileSync(path.join(clean, '.env'), 'A=1\n');
  fs.writeFileSync(path.join(clean, '.gitignore'), '.env\n');
  fs.writeFileSync(path.join(clean, '.npmrc'), 'save-exact=true\n');
  git(clean, ['init', '-q']);
  return dir;
}

function runGuard(guardPath, fx, cwd) {
  const host = fx.copilot ? 'copilot' : fx.host;
  const argv = [guardPath].concat(host ? ['--' + host] : []);
  const input = fx.raw !== undefined ? fx.raw : JSON.stringify(Object.assign({ cwd }, fx.payload));
  const r = spawnSync(process.execPath, argv, { input, encoding: 'utf8', timeout: 10000 });
  // Antigravity must always get an answer; for the other tools silence means allow.
  let decision = host === 'agy' ? 'no answer' : 'allow';
  const out = (r.stdout || '').trim();
  if (out) {
    try {
      const j = JSON.parse(out);
      decision = (j.hookSpecificOutput && j.hookSpecificOutput.permissionDecision) || j.permissionDecision || j.permission || j.decision || 'allow';
    } catch (e) {
      decision = 'unparseable:' + out.slice(0, 40);
    }
  }
  return { decision, exit: r.status, out };
}

function testGuard(guardPath) {
  const rows = [];
  let fails = 0;
  const cwd = makeFixtureRepo();
  for (const fx of FIXTURES) {
    const r = runGuard(guardPath, fx, cwd);
    const expectExit = fx.exit !== undefined ? fx.exit : 0;
    const ok = r.decision === fx.expect && r.exit === expectExit;
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + fx.name.padEnd(48) + ' expect=' + fx.expect + '/' + expectExit + ' got=' + r.decision + '/' + r.exit);
  }
  try {
    fs.rmSync(cwd, { recursive: true, force: true });
  } catch (e) {
    // Temp cleanup is best effort.
  }
  return { rows, fails };
}

function testPromptGuard(p) {
  const rows = [];
  let fails = 0;
  const c = spawnSync(process.execPath, [p], { input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', user_input: 'hi' }), encoding: 'utf8', timeout: 10000 });
  const okC = c.status === 0 && /AGENT GUARD ACTIVE/.test(c.stdout) && !/^\s*\{/.test(c.stdout);
  if (!okC) fails++;
  rows.push((okC ? 'PASS' : 'FAIL') + '  prompt-guard claude plain text');
  const g = spawnSync(process.execPath, [p, '--copilot'], { input: JSON.stringify({ sessionId: 'x', source: 'startup' }), encoding: 'utf8', timeout: 10000 });
  let okG = false;
  try {
    okG = g.status === 0 && /AGENT GUARD ACTIVE/.test(JSON.parse(g.stdout).additionalContext);
  } catch (e) {
    okG = false;
  }
  if (!okG) fails++;
  rows.push((okG ? 'PASS' : 'FAIL') + '  prompt-guard copilot additionalContext json');
  const texts = { cursor: (s) => JSON.parse(s).additional_context, agy: (s) => JSON.parse(s).injectSteps[0].systemMessage.systemMessage, codex: (s) => (/^\s*\{/.test(s) ? '' : s) };
  for (const host of Object.keys(texts)) {
    const r = spawnSync(process.execPath, [p, '--' + host], { input: '{}', encoding: 'utf8', timeout: 10000 });
    let ok = false;
    try {
      ok = r.status === 0 && /AGENT GUARD ACTIVE/.test(texts[host](r.stdout));
    } catch (e) {
      ok = false;
    }
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  prompt-guard ' + host + ' context format');
  }
  return { rows, fails };
}

function testLogger(p) {
  const rows = [];
  let fails = 0;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-scaffold-'));
  const run = (payload, flag) => spawnSync(process.execPath, [p].concat(flag || []), { input: JSON.stringify(Object.assign({ cwd: tmp }, payload)), encoding: 'utf8', timeout: 10000 });
  run({ tool_name: 'Edit', tool_input: { file_path: 'src/a.js' } });
  run({ tool_name: 'Bash', tool_input: { command: 'git status' } });
  run({ toolName: 'bash', toolArgs: { command: 'npm install foo' } });
  const claudeLog = path.join(tmp, 'docs', 'activity-log', 'claude-activity.md');
  const copilotLog = path.join(tmp, 'docs', 'activity-log', 'copilot-activity.md');
  const c = fs.existsSync(claudeLog) ? fs.readFileSync(claudeLog, 'utf8') : '';
  const g = fs.existsSync(copilotLog) ? fs.readFileSync(copilotLog, 'utf8') : '';
  const okC = /src\/a\.js/.test(c) && !/git status/.test(c);
  const okG = /npm install foo/.test(g);
  if (!okC) fails++;
  if (!okG) fails++;
  rows.push((okC ? 'PASS' : 'FAIL') + '  activity-logger claude (logs Edit, skips git status)');
  rows.push((okG ? 'PASS' : 'FAIL') + '  activity-logger copilot');
  const log = (host) => {
    try {
      return fs.readFileSync(path.join(tmp, 'docs', 'activity-log', host + '-activity.md'), 'utf8');
    } catch (e) {
      return '';
    }
  };
  run({ hook_event_name: 'postToolUse', cursor_version: '1', tool_name: 'Write', tool_input: { file_path: 'src/c.ts' } }, '--cursor');
  const agy = run({ toolCall: { name: 'run_command', args: { CommandLine: 'npm install bar' } } }, '--agy');
  run({ tool_name: 'apply_patch', tool_input: { command: PATCH('*** Add File: src/x.ts', '+1', '*** Delete File: old.ts') } }, '--codex');
  // Cursor also runs the hooks in .claude/settings.json; with its own wiring present that second call must log nothing.
  fs.mkdirSync(path.join(tmp, '.cursor'));
  fs.writeFileSync(path.join(tmp, '.cursor', 'hooks.json'), '{}');
  run({ cursor_version: '1', tool_name: 'Write', tool_input: { file_path: 'src/twice.ts' } });
  const more = [
    [/src\/c\.ts/.test(log('cursor')) && !/twice/.test(log('cursor') + log('claude')), 'activity-logger cursor (one line per edit)'],
    [/npm install bar/.test(log('agy')) && agy.stdout === '{}', 'activity-logger agy (and answers {})'],
    [/src\/x\.ts, old\.ts/.test(log('codex')), 'activity-logger codex (files of a patch)'],
  ];
  for (const [ok, label] of more) {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  }
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (e) {
    // Temp cleanup is best effort.
  }
  return { rows, fails };
}

function testJson(files) {
  const rows = [];
  let fails = 0;
  for (const f of files) {
    let ok = false;
    try {
      JSON.parse(fs.readFileSync(f, 'utf8'));
      ok = true;
    } catch (e) {
      ok = false;
    }
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  valid JSON: ' + path.basename(f));
  }
  return { rows, fails };
}

// Every template must fill with no mechanical placeholder left behind.
function testTemplates() {
  const rows = [];
  let fails = 0;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-scaffold-'));
  const dir = path.join(SKILL_DIR, 'assets', 'templates');
  for (const f of fs.readdirSync(dir).sort()) {
    const r = spawnSync(process.execPath, [path.join(__dirname, 'scaffold.js'), 'fill', f, tmp], { encoding: 'utf8', timeout: 20000 });
    const left = Array.from(new Set((r.stdout || '').match(/\{\{[A-Z0-9_]+\}\}/g) || []));
    const ok = r.status === 0 && !!r.stdout && left.length === 0;
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  template fills: ' + f + (left.length ? ' (unfilled: ' + left.join(', ') + ')' : ''));
  }
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (e) {
    // Temp cleanup is best effort.
  }
  return { rows, fails };
}

// Copilot must get the same skills as Claude Code: a copilot-only and a both fast run each leave a .github/skills copy
// of every scaffold skill, frontmatter on line 1, and a second mirror run changes nothing.
function testSkillParity() {
  const rows = [];
  let fails = 0;
  const check = (ok, label) => {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  };
  const scaffold = path.join(__dirname, 'scaffold.js');
  for (const tools of ['copilot', 'both']) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-scaffold-skills-'));
    try {
      fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'parity', scripts: { test: 'node -e 0' }, dependencies: { react: '18', express: '4' } }));
      fs.mkdirSync(path.join(tmp, 'src', 'components'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'src', 'controllers'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'src', 'components', 'A.tsx'), 'export const A = () => null;\n');
      fs.writeFileSync(path.join(tmp, 'src', 'controllers', 'a.js'), 'module.exports = {};\n');
      const r = spawnSync(process.execPath, [scaffold, 'init', tmp, '--tools', tools], { encoding: 'utf8', timeout: 30000 });
      check(r.status === 0, 'scaffold init --tools ' + tools + ' exits 0');
      const claudeSkills = path.join(tmp, '.claude', 'skills');
      const names = fs.existsSync(claudeSkills) ? fs.readdirSync(claudeSkills).sort() : [];
      check(names.length >= 3, '--tools ' + tools + ': skills written (' + names.join(', ') + ')');
      const missing = names.filter((n) => !fs.existsSync(path.join(tmp, '.github', 'skills', n, 'SKILL.md')));
      check(missing.length === 0, '--tools ' + tools + ': every skill has a .github/skills copy' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''));
      const bad = names.filter((n) => {
        try {
          return !/^---\r?\nname: /.test(fs.readFileSync(path.join(tmp, '.github', 'skills', n, 'SKILL.md'), 'utf8'));
        } catch (e) {
          return true;
        }
      });
      check(bad.length === 0, '--tools ' + tools + ': .github/skills copies keep frontmatter on line 1' + (bad.length ? ' (bad: ' + bad.join(', ') + ')' : ''));
      const invalid = [];
      const claudePaths = [];
      for (const n of names) {
        let text = '';
        try {
          text = fs.readFileSync(path.join(tmp, '.github', 'skills', n, 'SKILL.md'), 'utf8');
        } catch (e) {
          continue;
        }
        const pr = validateSkill(text, n);
        if (pr.length) invalid.push(n + ': ' + pr.join('; '));
        // The provenance marker names its .claude source on purpose; every other line must point at .github/.
        const rest = text.split('\n').filter((l) => !l.startsWith('<!-- Generated from .claude/')).join('\n');
        if (/\r\n/.test(text) || /\.claude\/(rules|skills|agents)\//.test(rest)) claudePaths.push(n);
      }
      check(invalid.length === 0, '--tools ' + tools + ': .github/skills copies meet the Agent Skills spec' + (invalid.length ? ' (' + invalid.join(' | ') + ')' : ''));
      check(claudePaths.length === 0, '--tools ' + tools + ': .github/skills copies use LF and point at .github/ files, not .claude/' + (claudePaths.length ? ' (' + claudePaths.join(', ') + ')' : ''));
      const again = spawnSync(process.execPath, [scaffold, 'mirror', tmp], { encoding: 'utf8', timeout: 30000 });
      let res = [];
      try {
        res = JSON.parse(again.stdout);
      } catch (e) {
        res = [{ action: 'unparsable' }];
      }
      const changed = res.filter((x) => x.action !== 'unchanged');
      check(again.status === 0 && changed.length === 0, '--tools ' + tools + ': second mirror run is a no-op' + (changed.length ? ' (' + changed.map((x) => x.target + ':' + x.action).join(', ') + ')' : ''));
    } finally {
      try {
        fs.rmSync(tmp, { recursive: true, force: true });
      } catch (e) {
        // Temp cleanup is best effort.
      }
    }
  }
  return { rows, fails };
}

// The scaffold for each tool alone and for all five: every file the tool reads is there, a re-run changes nothing,
// a tool added later joins the first, and the user's own hooks in a shared wiring file survive.
function testAllTools() {
  const rows = [];
  let fails = 0;
  const check = (ok, label) => {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  };
  const go = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'scaffold.js')].concat(args), { encoding: 'utf8', timeout: 30000 });
  const changed = (r) => {
    try {
      return JSON.parse(r.stdout).filter((x) => x.action !== 'unchanged').map((x) => x.target + ':' + x.action);
    } catch (e) {
      return ['unparsable'];
    }
  };
  const tmps = [];
  const project = () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-scaffold-tools-'));
    tmps.push(tmp);
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'five', type: 'module', dependencies: { react: '18' } }));
    return tmp;
  };
  try {
    for (const tools of ['cursor', 'agy', 'codex', 'all']) {
      const tmp = project();
      const ids = tools === 'all' ? Object.keys(TOOLS) : [tools];
      const r = go('init', tmp, '--tools', tools);
      const problems = toolRows(tmp, ids).filter((x) => !x[0]).map((x) => x[1]);
      check(r.status === 0 && !problems.length, '--tools ' + tools + ': every file is in place' + (problems.length ? ' (' + problems.join(' | ') + ')' : ''));
      check(installedTools(tmp).join() === ids.join(), '--tools ' + tools + ': wires the guard for exactly those tools');
      // The project is "type": "module" (every new Vite app is): the hook scripts must still run there.
      const hook = (f, input) => spawnSync(process.execPath, [path.join(tmp, '.claude', 'hooks', f)], { cwd: tmp, input: JSON.stringify(input), encoding: 'utf8', timeout: 10000 });
      const ran = [hook('guard.js', B('git push --force')), hook('prompt-guard.js', {}), hook('activity-logger.js', {})];
      check(ran.every((x) => x.status === 0) && /"deny"/.test(ran[0].stdout), '--tools ' + tools + ': the hooks run in an ES module project');
      const again = changed(go('init', tmp, '--tools', tools)).concat(changed(go('mirror', tmp)));
      check(!again.length, '--tools ' + tools + ': a second run changes nothing' + (again.length ? ' (' + again.join(', ') + ')' : ''));
      check(go('validate', tmp).status === 0, '--tools ' + tools + ': skill copies meet the Agent Skills spec');
    }
    const own = project();
    const user = {
      cursor: { version: 1, hooks: { afterFileEdit: [{ command: 'npm run format' }], preToolUse: [{ command: 'node mine.js' }] } },
      codex: { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'node mine.js' }] }] } },
      agy: { mine: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'node mine.js' }] }] } },
    };
    const file = (id) => path.join(own, TOOLS[id].wiring);
    for (const id of Object.keys(user)) {
      fs.mkdirSync(path.dirname(file(id)), { recursive: true });
      fs.writeFileSync(file(id), JSON.stringify(user[id]));
    }
    go('hooks', own, '--tools', 'cursor,agy,codex');
    for (const id of Object.keys(user)) {
      const text = fs.readFileSync(file(id), 'utf8');
      check(text.includes('mine.js') && text.includes('.claude/hooks/guard.js') && (id !== 'cursor' || text.includes('npm run format')), id + ': the guard is added beside the user\'s own hooks');
    }
    fs.writeFileSync(file('codex'), '{ broken');
    go('hooks', own, '--tools', 'codex');
    check(fs.readFileSync(file('codex'), 'utf8') === '{ broken' && fs.existsSync(path.join(own, '.codex', 'hooks.generated.json')), 'codex: a broken hooks file is left alone and the wiring saved beside it');
    const typo = project();
    const bad = go('init', typo, '--tools', 'claude,cursro');
    check(bad.status === 1 && /cursro/.test(bad.stderr) && !fs.existsSync(path.join(typo, 'AGENTS.md')), 'a misspelled tool name is an error and writes nothing');
  } finally {
    for (const t of tmps) {
      try {
        fs.rmSync(t, { recursive: true, force: true });
      } catch (e) {
        // Temp cleanup is best effort.
      }
    }
  }
  return { rows, fails };
}

// The decision log: created with docs/ in a new project, added to an existing docs/ without touching it, placed in the
// ADR folder a project already has, and never replaced.
function testDecisionLog() {
  const rows = [];
  let fails = 0;
  const check = (ok, label) => {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  };
  const go = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'scaffold.js')].concat(args), { encoding: 'utf8', timeout: 30000 });
  const tmps = [];
  const project = (files) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-scaffold-adr-'));
    tmps.push(tmp);
    for (const f of Object.keys(files)) {
      fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
      fs.writeFileSync(path.join(tmp, f), files[f]);
    }
    return tmp;
  };
  const read = (root, f) => (fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8') : '');
  try {
    const empty = project({});
    go('adr', empty, '--dry-run');
    check(!fs.existsSync(path.join(empty, 'docs')), 'adr --dry-run writes nothing');
    go('init', empty, '--tools', 'claude');
    check(/## Decisions/.test(read(empty, 'docs/adr/decisions.md')), 'no docs/: docs/adr/decisions.md is created');
    check(read(empty, 'AGENTS.md').includes('`docs/adr/decisions.md`'), 'AGENTS.md names the decision log');

    const own = { 'docs/guide.md': 'my guide\n', 'docs/api/index.md': 'my api\n' };
    const docs = project(own);
    go('init', docs, '--tools', 'all');
    check(Object.keys(own).every((f) => read(docs, f) === own[f]) && !!read(docs, 'docs/adr/decisions.md'), 'existing docs/: its files stay and the log is added');

    for (const dir of ['docs/ADRs', 'docs/decisions', 'docs/architecture/decisions']) {
      const old = project({ [dir + '/0001-db.md']: 'mine\n' });
      go('init', old, '--tools', 'claude');
      check(read(old, dir + '/0001-db.md') === 'mine\n' && !!read(old, dir + '/decisions.md') && !fs.existsSync(path.join(old, 'docs', 'adr', 'decisions.md')) && read(old, 'AGENTS.md').includes('`' + dir + '/decisions.md`'), 'existing ' + dir + '/: the log goes in there and AGENTS.md names it');
    }

    const bullet = '- 2026-01-02: Use SQLite because it is one file.\n';
    fs.appendFileSync(path.join(docs, 'docs/adr/decisions.md'), bullet);
    const before = read(docs, 'docs/adr/decisions.md');
    go('init', docs, '--tools', 'all');
    go('init', docs, '--tools', 'all', '--force');
    check(read(docs, 'docs/adr/decisions.md') === before && fs.readdirSync(path.join(docs, 'docs/adr')).length === 1, 'a log with decisions survives a second run and --force');
  } finally {
    for (const t of tmps) {
      try {
        fs.rmSync(t, { recursive: true, force: true });
      } catch (e) {
        // Temp cleanup is best effort.
      }
    }
  }
  return { rows, fails };
}

// What each scaffolded tool needs in the repo, as [ok, label] rows.
function toolRows(root, ids) {
  const out = [];
  const read = (f) => {
    try {
      return fs.readFileSync(path.join(root, f), 'utf8');
    } catch (e) {
      return '';
    }
  };
  const names = (dir) => {
    try {
      return fs.readdirSync(path.join(root, dir)).sort();
    } catch (e) {
      return [];
    }
  };
  const rules = names('.claude/rules').filter((f) => /\.md$/.test(f) && !/\.generated\.md$/.test(f)).map((f) => f.slice(0, -3));
  const skills = ['code-quality', 'frontend-skills', 'backend-skills', 'frontend-design', 'backend-design'].filter((n) => read('.claude/skills/' + n + '/SKILL.md'));
  for (const id of ids) {
    const t = TOOLS[id];
    let wired = false;
    try {
      const j = JSON.parse(read(t.wiring));
      const group = id === 'agy' ? j['agent-guard'] : j.hooks;
      const flag = id === 'claude' ? '' : ' --' + id;
      wired = JSON.stringify(group.PreToolUse || group.preToolUse).includes('.claude/hooks/guard.js' + flag);
      if (id === 'claude') wired = wired && j.permissions.deny.some((x) => /\.env/.test(x));
      if (id === 'cursor') wired = wired && ['beforeShellExecution', 'beforeMCPExecution'].every((e) => JSON.stringify(group[e]).includes('guard.js'));
    } catch (e) {
      wired = false;
    }
    out.push([wired, t.label + ': ' + t.wiring + ' wires guard.js' + (id === 'claude' ? ' and denies .env' : '')]);
    out.push([!!read(t.agent), t.label + ': sub-agent ' + t.agent]);
    const missing = [];
    if (t.rules) missing.push(...rules.map(t.rules).filter((f) => !read(f)));
    if (t.skills) missing.push(...skills.map((n) => t.skills + '/' + n + '/SKILL.md').filter((f) => !read(f)));
    if (t.rules || t.skills) out.push([!missing.length, t.label + ': copies of the rules and skills' + (missing.length ? ' (missing: ' + missing.join(', ') + '; run: scaffold.js mirror .)' : '')]);
  }
  return out;
}

// Every skill this plugin ships or writes must meet the Agent Skills spec that Copilot applies:
// the plugin's own skills, the starters, and each skill template once filled.
function testSkillSpec() {
  const rows = [];
  let fails = 0;
  const check = (problems, label) => {
    if (problems.length) fails++;
    rows.push((problems.length ? 'FAIL' : 'PASS') + '  skill spec: ' + label + (problems.length ? ' (' + problems.join('; ') + ')' : ''));
  };
  const pluginSkills = path.resolve(SKILL_DIR, '..');
  for (const n of fs.readdirSync(pluginSkills).sort()) {
    const f = path.join(pluginSkills, n, 'SKILL.md');
    if (fs.existsSync(f)) check(validateSkill(fs.readFileSync(f, 'utf8'), n), 'skills/' + n);
  }
  const starters = path.join(SKILL_DIR, 'assets', 'starters');
  for (const n of fs.readdirSync(starters).sort()) {
    const f = path.join(starters, n, 'SKILL.md');
    if (fs.existsSync(f)) check(validateSkill(fs.readFileSync(f, 'utf8'), n), 'starter ' + n);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-scaffold-spec-'));
  for (const t of ['code-quality', 'frontend-skills', 'backend-skills']) {
    // A long project name, to keep headroom under the 1024-character description limit.
    const r = spawnSync(process.execPath, [path.join(__dirname, 'scaffold.js'), 'fill', t + '.SKILL.md.tpl', tmp, '--vars', 'PROJECT_NAME=' + 'x'.repeat(60)], { encoding: 'utf8', timeout: 20000 });
    check(r.status === 0 ? validateSkill(r.stdout, t) : ['fill failed'], 'template ' + t + ' (filled, 60-char project name)');
  }
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (e) {
    // Temp cleanup is best effort.
  }
  return { rows, fails };
}

// The update skill's refresh step on a scaffolded project: replaces the scaffold's own hook scripts, keeps a
// rewritten one (new copy as .generated), leaves the rest unchanged, and a second run changes nothing it owns.
function testUpdateRefresh() {
  const rows = [];
  let fails = 0;
  const check = (ok, label) => {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  };
  const updater = path.resolve(SKILL_DIR, '..', 'update', 'scripts', 'update.js');
  if (!fs.existsSync(updater)) return { rows: ['SKIP  update skill not found next to agent-scaffold'], fails: 0 };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-update-'));
  try {
    spawnSync(process.execPath, [path.join(__dirname, 'scaffold.js'), 'init', tmp, '--tools', 'all'], { encoding: 'utf8', timeout: 30000 });
    const hooks = path.join(tmp, '.claude', 'hooks');
    fs.writeFileSync(path.join(hooks, 'guard.js'), '/*\n * agent-scaffold guard.js (an older version)\n */\n');
    fs.writeFileSync(path.join(hooks, 'activity-logger.js'), '// my own logger\n');
    // An old Cursor wiring with a hook of the user's own, a lost Codex wiring and a stale Antigravity rule copy.
    fs.writeFileSync(path.join(tmp, '.cursor', 'hooks.json'), JSON.stringify({ version: 1, hooks: { stop: [{ command: 'node mine.js' }], beforeShellExecution: [{ command: 'node .claude/hooks/guard.js' }] } }));
    fs.rmSync(path.join(tmp, '.codex', 'hooks.json'));
    fs.rmSync(path.join(hooks, 'package.json'));
    fs.rmSync(path.join(tmp, 'docs', 'adr'), { recursive: true });
    fs.appendFileSync(path.join(tmp, '.agents', 'rules', 'tech-stack.md'), 'stale\n');
    const go = (extra) => {
      const r = spawnSync(process.execPath, [updater, 'refresh', tmp, '--no-cli'].concat(extra || []), { encoding: 'utf8', timeout: 60000 });
      try {
        return JSON.parse(r.stdout);
      } catch (e) {
        return { status: 'unparsable: ' + (r.stderr || r.stdout).slice(0, 80), actions: [] };
      }
    };
    const act = (res, f) => (res.actions.find((a) => a.file === f) || {}).action;
    const dry = go(['--dry-run']);
    check(dry.status === 'dry run' && act(dry, '.claude/hooks/guard.js') === 'updated', 'update refresh --dry-run lists guard.js as updated');
    check(fs.readFileSync(path.join(hooks, 'guard.js'), 'utf8').includes('older version'), 'update refresh --dry-run leaves guard.js as it was');
    const res = go();
    const fresh = (f) => fs.readFileSync(path.join(SKILL_DIR, 'assets', 'hooks', f), 'utf8');
    check(res.status === 'done' && fs.readFileSync(path.join(hooks, 'guard.js'), 'utf8') === fresh('guard.js'), 'update refresh replaces the scaffold-made guard.js');
    check(act(res, '.claude/hooks/activity-logger.js') === 'generated' && fs.readFileSync(path.join(hooks, 'activity-logger.js'), 'utf8') === '// my own logger\n' && fs.existsSync(path.join(hooks, 'activity-logger.generated.js')), 'update refresh keeps a rewritten hook and writes .generated beside it');
    const cursor = fs.readFileSync(path.join(tmp, '.cursor', 'hooks.json'), 'utf8');
    check(act(res, '.cursor/hooks.json') === 'merged' && cursor.includes('mine.js') && !/guard\.js"/.test(cursor), 'update refresh replaces the old Cursor wiring and keeps the user\'s hook');
    check(act(res, '.codex/hooks.json') === 'written' && act(res, '.claude/hooks/package.json') === 'written' && res.next.some((n) => n.includes('/hooks')), 'update refresh restores a lost Codex wiring and says to approve it');
    check(act(res, '.agents/rules/tech-stack.md') === 'overwritten' && res.tools.length === 5, 'update refresh renews the rule and skill copies of every tool');
    check(act(dry, 'docs/adr/decisions.md') === 'written' && act(res, 'docs/adr/decisions.md') === 'written' && fs.existsSync(path.join(tmp, 'docs', 'adr', 'decisions.md')), 'update refresh adds a missing decision log');
    const again = go();
    const changed = again.actions.filter((a) => a.action !== 'unchanged' && a.file !== '.claude/hooks/activity-logger.js');
    check(changed.length === 0, 'second update refresh changes nothing' + (changed.length ? ' (' + changed.map((a) => a.file + ':' + a.action).join(', ') + ')' : ''));
    const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-update-bare-'));
    const none = spawnSync(process.execPath, [updater, 'refresh', bare, '--no-cli'], { encoding: 'utf8', timeout: 30000 });
    check(/not scaffolded/.test(none.stdout), 'update refresh on an unscaffolded folder says so and writes nothing');
    fs.rmSync(bare, { recursive: true, force: true });
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch (e) {
      // Temp cleanup is best effort.
    }
  }
  return { rows, fails };
}

// The update-plugins script against fake CLIs on PATH: it updates what is installed, leaves synced plugins and
// failed marketplaces alone, honours --only, and reports the versions it reads back.
function testUpdatePlugins() {
  const rows = [];
  let fails = 0;
  const check = (ok, label) => {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  };
  const script = path.resolve(SKILL_DIR, '..', 'update-plugins', 'scripts', 'update-plugins.js');
  if (!fs.existsSync(script)) return { rows: ['SKIP  update-plugins skill not found next to agent-scaffold'], fails: 0 };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-plugins-'));
  const log = path.join(tmp, 'calls.log');
  const fake = path.join(tmp, 'fake.js');
  fs.writeFileSync(fake, `
const fs = require('fs');
const log = ${JSON.stringify(log)};
const a = process.argv.slice(2);
const line = a.join(' ');
fs.appendFileSync(log, line + '\\n');
const done = fs.readFileSync(log, 'utf8');
const v = (cmd) => (done.includes(cmd) ? '2.0.0' : '1.0.0');
if (line === 'claude plugin list --json') console.log(JSON.stringify([
  { id: 'one@good', version: v('claude plugin update one@good'), scope: 'user' },
  { id: 'two@bad', version: '1.0.0', scope: 'user' },
  { id: 'three@synced', version: '1.0.0', scope: 'synced' }]));
else if (line === 'copilot plugin list --json') console.log(JSON.stringify([
  { name: 'four', marketplace: 'good', version: '1.0.0', source: 'installed' },
  { name: 'built', marketplace: '', version: '1.0.0', source: 'builtin' }]));
else if (line === 'codex plugin marketplace list') console.log('openai-bundled\\tx\\nmine\\ty');
else if (line.startsWith('npm ls')) console.log(JSON.stringify({ dependencies: { ctx7: { version: v('npm install -g ctx7@latest') } } }));
else if (line.startsWith('npm view')) console.log('2.0.0');
else if (line === 'claude plugin marketplace update bad') { console.error('no such host'); process.exit(1); }
else console.log('ok');
`);
  for (const c of ['claude', 'copilot', 'codex', 'npm']) {
    if (process.platform === 'win32') fs.writeFileSync(path.join(tmp, c + '.cmd'), '@"' + process.execPath + '" "' + fake + '" ' + c + ' %*\r\n');
    else fs.writeFileSync(path.join(tmp, c), '#!/bin/sh\nexec "' + process.execPath + '" "' + fake + '" ' + c + ' "$@"\n', { mode: 0o755 });
  }
  const env = Object.assign({}, process.env);
  const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  env[key] = tmp + path.delimiter + env[key];
  const go = (args) => {
    fs.writeFileSync(log, '');
    const r = spawnSync(process.execPath, [script].concat(args), { encoding: 'utf8', timeout: 60000, env });
    try {
      return Object.assign(JSON.parse(r.stdout), { calls: fs.readFileSync(log, 'utf8') });
    } catch (e) {
      return { rows: [], calls: '', tools: [], code: r.status };
    }
  };
  try {
    const c = go(['check']);
    check(c.tools.length === 4 && !/ (update|upgrade|install) /.test(c.calls), 'update-plugins check lists every tool and changes nothing');
    const u = go(['update']);
    const st = (n) => (u.rows.find((r) => r.name === n) || {}).status;
    check(st('one@good') === 'updated' && st('ctx7') === 'updated' && st('four@good') === 'already the latest' && st('mine') === 'refreshed', 'update-plugins reports the versions it reads back');
    check(st('two@bad') === 'failed' && !u.calls.includes('plugin update two@bad'), 'update-plugins does not update from a marketplace that failed to refresh');
    check(st('three@synced') === 'skipped' && !u.calls.includes('update three@synced') && !st('built') && !st('openai-bundled'), 'update-plugins leaves synced and built-in plugins alone');
    const o = go(['update', '--only', 'four,nope']);
    check(o.rows.length === 1 && o.rows[0].name === 'four@good' && o.notFound.join() === 'nope', 'update-plugins --only updates just that plugin and names what is not installed');
    check(go(['update', '--tools', 'cursor']).code === 1, 'update-plugins refuses a tool it does not cover');
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch (e) {
      // Temp cleanup is best effort.
    }
  }
  return { rows, fails };
}

// The verify-setup script on a project: says "not set up" in a bare folder, and in a scaffolded one with a missing
// file reports the failure and the notes that are still drafts.
function testVerifySetup() {
  const rows = [];
  let fails = 0;
  const check = (ok, label) => {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  };
  const script = path.resolve(SKILL_DIR, '..', 'verify-setup', 'scripts', 'verify-setup.js');
  if (!fs.existsSync(script)) return { rows: ['SKIP  verify-setup skill not found next to agent-scaffold'], fails: 0 };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-verify-'));
  const go = () => {
    const r = spawnSync(process.execPath, [script, tmp, '--only', 'scaffold'], { encoding: 'utf8', timeout: 120000 });
    try {
      return JSON.parse(r.stdout);
    } catch (e) {
      return { parts: { scaffold: [] } };
    }
  };
  try {
    const bare = go();
    check(bare.working === true && (bare.parts.scaffold[0] || {}).status === 'info', 'verify-setup calls a bare folder not set up, not broken');
    spawnSync(process.execPath, [path.join(__dirname, 'scaffold.js'), 'init', tmp, '--tools', 'both'], { encoding: 'utf8', timeout: 30000 });
    fs.rmSync(path.join(tmp, '.claude', 'hooks', 'activity-logger.js'));
    const res = go();
    const st = (n) => (res.parts.scaffold.find((c) => c.name.includes(n)) || {}).status;
    check(res.working === false && st('activity-logger.js') === 'fail', 'verify-setup reports a missing scaffold file as broken');
    check(st('Project notes complete') === 'warn', 'verify-setup reports draft notes');
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch (e) {
      // Temp cleanup is best effort.
    }
  }
  return { rows, fails };
}

// The computer check: runs anywhere, finds the running Node.js, and with an empty PATH reports git as a
// failure with an install hint for this operating system instead of crashing.
function testDoctor() {
  const rows = [];
  let fails = 0;
  const check = (ok, label) => {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  };
  const doc = path.join(__dirname, 'doctor.js');
  const parse = (r) => {
    try {
      return JSON.parse(r.stdout);
    } catch (e) {
      return null;
    }
  };
  const normal = parse(spawnSync(process.execPath, [doc, '.'], { encoding: 'utf8', timeout: 120000 }));
  const byId = (res, id) => (res && res.checks.find((c) => c.id === id)) || {};
  check(!!normal && typeof normal.ready === 'boolean' && byId(normal, 'node').status === 'ok', 'doctor runs and finds Node.js');
  check(!!normal && normal.checks.every((c) => ['ok', 'warn', 'fail', 'info'].includes(c.status) && (c.status === 'ok' || c.status === 'info' || c.fix)), 'doctor gives every warn and fail a fix');
  const env = Object.assign({}, process.env, { PATH: path.dirname(process.execPath) + (process.platform === 'win32' ? ';' + path.join(process.env.SystemRoot || 'C:\\Windows', 'System32') : ':/usr/bin/false-dir') });
  delete env.Path;
  const bare = parse(spawnSync(process.execPath, [doc, '.'], { encoding: 'utf8', timeout: 120000, env }));
  const git = byId(bare, 'git');
  check(!!bare && (git.status === 'fail' ? bare.ready === false && !!git.fix : git.status === 'ok'), 'doctor with git off PATH fails git with a fix (' + (git.status || 'no result') + ')');
  return { rows, fails };
}

// One plugin, several manifests (Copilot Agent Plugins 1.0, Claude Code, marketplace catalogs); they must agree.
function testManifests() {
  const root = path.resolve(SKILL_DIR, '..', '..');
  const rows = [];
  let fails = 0;
  const load = (p) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
    } catch (e) {
      return null;
    }
  };
  const check = (ok, label) => {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  };
  if (!fs.existsSync(path.join(root, 'plugin.json'))) return { rows: ['SKIP  plugin.json not found two levels above the skill (not a plugin checkout)'], fails: 0 };
  const ap = load('plugin.json') || {};
  const allowed = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions'];
  const extra = Object.keys(ap).filter((k) => !allowed.includes(k));
  check(/^https:\/\/agent-plugins\.org\/schemas\/1\.[01]\.0\/plugin\.schema\.json$/.test(ap.$schema || ''), 'plugin.json declares a recognized Agent Plugins $schema');
  check(typeof ap.name === 'string' && /^[a-z0-9]([a-z0-9.-]{0,62}[a-z0-9])?$/.test(ap.name) && !/--|\.\./.test(ap.name), 'plugin.json name meets the Agent Plugins name rules');
  check(extra.length === 0, 'plugin.json has only Agent Plugins 1.0 fields' + (extra.length ? ' (unknown: ' + extra.join(', ') + ')' : ''));
  if (fs.existsSync(path.join(root, '.claude-plugin', 'plugin.json'))) {
    const claude = load('.claude-plugin/plugin.json') || {};
    check(claude.name === ap.name && claude.version === ap.version, '.claude-plugin/plugin.json matches plugin.json name and version');
  }
  const names = [];
  for (const p of ['.github/plugin/marketplace.json', '.claude-plugin/marketplace.json']) {
    if (!fs.existsSync(path.join(root, p))) {
      rows.push('SKIP  ' + p + ' not present');
      continue;
    }
    const m = load(p) || {};
    const entry = Array.isArray(m.plugins) ? m.plugins.find((x) => x.name === ap.name) : null;
    check(!!(m.name && m.owner && m.owner.name && entry && entry.source && (!entry.version || entry.version === ap.version)), p + ' lists ' + ap.name + ' with a source and no stale version');
    names.push(m.name);
  }
  if (names.length > 1) check(names.every((n) => n === names[0]), 'marketplace name is the same in every catalog (' + names.join(', ') + ')');
  return { rows, fails };
}

function selfTest(only) {
  const parts = {
    guard: () => testGuard(path.join(ASSETS_HOOKS, 'guard.js')),
    prompt: () => testPromptGuard(path.join(ASSETS_HOOKS, 'prompt-guard.js')),
    logger: () => testLogger(path.join(ASSETS_HOOKS, 'activity-logger.js')),
    json: () => testJson(fs.readdirSync(ASSETS_HOOKS).filter((f) => f.endsWith('.json')).map((f) => path.join(ASSETS_HOOKS, f))),
    templates: testTemplates,
    spec: testSkillSpec,
    parity: testSkillParity,
    tools: testAllTools,
    adr: testDecisionLog,
    refresh: testUpdateRefresh,
    plugins: testUpdatePlugins,
    setup: testVerifySetup,
    doctor: testDoctor,
    manifests: testManifests,
  };
  const names = only ? only.split(',') : Object.keys(parts);
  const bad = names.filter((n) => !parts[n]);
  if (bad.length) {
    process.stderr.write('unknown part: ' + bad.join(', ') + '. Parts: ' + Object.keys(parts).join(', ') + '\n');
    process.exit(1);
  }
  return finish(names.map((n) => parts[n]()));
}

function repoTest(repo) {
  const root = path.resolve(repo);
  const rows = [];
  let fails = 0;
  const expectFiles = ['.claude/hooks/guard.js', '.claude/hooks/prompt-guard.js', '.claude/hooks/activity-logger.js', 'AGENTS.md'];
  for (const f of expectFiles) {
    const ok = fs.existsSync(path.join(root, f));
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  exists: ' + f);
  }
  const ids = scaffoldedTools(root);
  if (!ids.length) {
    fails++;
    rows.push('FAIL  no AI tool runs the guard: none of ' + Object.keys(TOOLS).map((id) => TOOLS[id].wiring).join(', ') + ' calls it');
  }
  for (const [ok, label] of toolRows(root, ids)) {
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + label);
  }
  for (const id of Object.keys(TOOLS)) if (!ids.includes(id)) rows.push('SKIP  ' + TOOLS[id].label + ' is not set up here');
  // Every skill copy, scaffold-made or not, must load: Copilot and VS Code skip a skill with a bad name silently.
  for (const dir of new Set(ids.map((id) => TOOLS[id].skills).filter(Boolean))) {
    const base = path.join(root, dir);
    if (!fs.existsSync(base)) continue;
    for (const n of fs.readdirSync(base).sort()) {
      const f = path.join(base, n, 'SKILL.md');
      if (!fs.existsSync(f)) continue;
      const pr = validateSkill(fs.readFileSync(f, 'utf8'), n);
      if (pr.length) fails++;
      rows.push((pr.length ? 'FAIL' : 'PASS') + '  ' + dir + '/' + n + '/SKILL.md meets the Agent Skills spec' + (pr.length ? ' (' + pr.join('; ') + ')' : ''));
    }
  }
  const log = adrLog(root);
  rows.push(fs.existsSync(path.join(root, log)) ? 'PASS  decision log: ' + log : 'NOTE  no decision log yet; run: scaffold.js adr .');
  const parts = [{ rows, fails }];
  const guard = path.join(root, '.claude', 'hooks', 'guard.js');
  if (fs.existsSync(guard)) parts.push(testGuard(guard));
  const generated = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === '.git') continue;
        walk(path.join(dir, e.name), depth + 1);
      } else if (/\.generated\.[a-z]+$/i.test(e.name)) generated.push(path.relative(root, path.join(dir, e.name)).replace(/\\/g, '/'));
    }
  };
  walk(root, 0);
  parts.push({ rows: generated.length ? ['NOTE  pending manual merge:'].concat(generated.map((g) => '      ' + g)) : ['NOTE  no .generated files pending'], fails: 0 });
  return finish(parts);
}

function finish(parts) {
  let fails = 0;
  for (const p of parts) {
    fails += p.fails;
    process.stdout.write(p.rows.join('\n') + '\n');
  }
  process.stdout.write('\n' + (fails === 0 ? 'ALL CHECKS PASSED' : fails + ' CHECK(S) FAILED') + '\n');
  process.exit(fails === 0 ? 0 : 1);
}

const arg = process.argv[2];
if (!arg) {
  process.stderr.write('usage: verify.js --self | verify.js <repo>\n');
  process.exit(1);
}
if (arg === '--self') selfTest(process.argv[3]);
else repoTest(arg);
