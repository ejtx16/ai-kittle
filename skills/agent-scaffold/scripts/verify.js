#!/usr/bin/env node
/*
 * agent-scaffold verify.js
 * Fixture-driven checks for the guard hooks and generated files.
 *
 *   node verify.js --self      test the bundled hook scripts, templates and plugin manifests
 *   node verify.js <repo>      test an installed repo (.claude/hooks, settings, copilot hooks, .github/skills copies, targets)
 *
 * Exit 1 when any check fails.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validateSkill } = require('./scaffold.js');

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
  const argv = [guardPath].concat(fx.copilot ? ['--copilot'] : []);
  const input = fx.raw !== undefined ? fx.raw : JSON.stringify(Object.assign({ cwd }, fx.payload));
  const r = spawnSync(process.execPath, argv, { input, encoding: 'utf8', timeout: 10000 });
  let decision = 'allow';
  const out = (r.stdout || '').trim();
  if (out) {
    try {
      const j = JSON.parse(out);
      decision = (j.hookSpecificOutput && j.hookSpecificOutput.permissionDecision) || j.permissionDecision || 'allow';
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
  return { rows, fails };
}

function testLogger(p) {
  const rows = [];
  let fails = 0;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-scaffold-'));
  const run = (payload) => spawnSync(process.execPath, [p], { input: JSON.stringify(Object.assign({ cwd: tmp }, payload)), encoding: 'utf8', timeout: 10000 });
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
    spawnSync(process.execPath, [path.join(__dirname, 'scaffold.js'), 'init', tmp, '--tools', 'both'], { encoding: 'utf8', timeout: 30000 });
    const hooks = path.join(tmp, '.claude', 'hooks');
    fs.writeFileSync(path.join(hooks, 'guard.js'), '/*\n * agent-scaffold guard.js (an older version)\n */\n');
    fs.writeFileSync(path.join(hooks, 'activity-logger.js'), '// my own logger\n');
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

function selfTest() {
  const parts = [
    testGuard(path.join(ASSETS_HOOKS, 'guard.js')),
    testPromptGuard(path.join(ASSETS_HOOKS, 'prompt-guard.js')),
    testLogger(path.join(ASSETS_HOOKS, 'activity-logger.js')),
    testJson([path.join(ASSETS_HOOKS, 'claude.settings.fragment.json'), path.join(ASSETS_HOOKS, 'copilot.hooks.json')]),
    testTemplates(),
    testSkillSpec(),
    testSkillParity(),
    testUpdateRefresh(),
    testDoctor(),
    testManifests(),
  ];
  return finish(parts);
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
  const settingsPath = path.join(root, '.claude', 'settings.json');
  const copilotPath = path.join(root, '.github', 'hooks', 'agent-guard.json');
  if (fs.existsSync(settingsPath)) {
    let ok = false;
    try {
      const s = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      ok = !!(s.hooks && s.hooks.PreToolUse && JSON.stringify(s.hooks.PreToolUse).includes('guard.js') && s.permissions && Array.isArray(s.permissions.deny) && s.permissions.deny.some((x) => /\.env/.test(x)));
    } catch (e) {
      ok = false;
    }
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  .claude/settings.json wires guard.js and denies .env');
  } else rows.push('SKIP  .claude/settings.json not present (copilot-only scaffold?)');
  if (fs.existsSync(copilotPath)) {
    let ok = false;
    try {
      const c = JSON.parse(fs.readFileSync(copilotPath, 'utf8'));
      ok = !!(c.hooks && c.hooks.preToolUse && JSON.stringify(c.hooks.preToolUse).includes('guard.js'));
    } catch (e) {
      ok = false;
    }
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  .github/hooks/agent-guard.json wires guard.js');
    // Copilot target: each scaffold skill in .claude/skills needs its .github/skills copy.
    const skillNames = ['code-quality', 'frontend-skills', 'backend-skills', 'frontend-design', 'backend-design'];
    for (const n of skillNames) {
      if (!fs.existsSync(path.join(root, '.claude', 'skills', n, 'SKILL.md'))) continue;
      const ok = fs.existsSync(path.join(root, '.github', 'skills', n, 'SKILL.md'));
      if (!ok) fails++;
      rows.push((ok ? 'PASS' : 'FAIL') + '  Copilot copy of skill ' + n + ': .github/skills/' + n + '/SKILL.md' + (ok ? '' : ' (run: scaffold.js mirror .)'));
    }
    // Every Copilot skill, scaffold-made or not, must load: Copilot and VS Code skip a skill with a bad name silently.
    const ghSkills = path.join(root, '.github', 'skills');
    if (fs.existsSync(ghSkills)) {
      for (const n of fs.readdirSync(ghSkills).sort()) {
        const f = path.join(ghSkills, n, 'SKILL.md');
        if (!fs.existsSync(f)) continue;
        const pr = validateSkill(fs.readFileSync(f, 'utf8'), n);
        if (pr.length) fails++;
        rows.push((pr.length ? 'FAIL' : 'PASS') + '  .github/skills/' + n + '/SKILL.md meets the Agent Skills spec' + (pr.length ? ' (' + pr.join('; ') + ')' : ''));
      }
    }
  } else rows.push('SKIP  .github/hooks/agent-guard.json not present (claude-only scaffold?)');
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
if (arg === '--self') selfTest();
else repoTest(arg);
