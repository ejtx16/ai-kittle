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

const FIXTURES = [
  { name: 'claude: cat .env', payload: { tool_name: 'Bash', tool_input: { command: 'cat .env' } }, expect: 'deny' },
  { name: 'claude: cd && cat .env', payload: { tool_name: 'Bash', tool_input: { command: 'cd "C:/x y" && cat .env | head' } }, expect: 'deny' },
  { name: 'claude: Read .env', payload: { tool_name: 'Read', tool_input: { file_path: '/repo/.env' } }, expect: 'deny' },
  { name: 'claude: Read .env.staging', payload: { tool_name: 'Read', tool_input: { file_path: 'C:\\repo\\.env.staging' } }, expect: 'deny' },
  { name: 'claude: Read .env.example', payload: { tool_name: 'Read', tool_input: { file_path: 'C:/x/.env.example' } }, expect: 'allow' },
  { name: 'claude: Read id_rsa', payload: { tool_name: 'Read', tool_input: { file_path: '/home/u/.ssh/id_rsa' } }, expect: 'deny' },
  { name: 'claude: Edit .npmrc', payload: { tool_name: 'Edit', tool_input: { file_path: '.npmrc', new_string: 'x' } }, expect: 'deny' },
  { name: 'claude: git push --force', payload: { tool_name: 'Bash', tool_input: { command: 'git push --force origin main' } }, expect: 'deny' },
  { name: 'claude: git push -f trailing', payload: { tool_name: 'Bash', tool_input: { command: 'git push origin main -f' } }, expect: 'deny' },
  { name: 'claude: git push +ref', payload: { tool_name: 'Bash', tool_input: { command: 'git push origin +main' } }, expect: 'deny' },
  { name: 'claude: git push normal', payload: { tool_name: 'Bash', tool_input: { command: 'git push origin feature/x' } }, expect: 'allow' },
  { name: 'claude: git push --follow-tags', payload: { tool_name: 'Bash', tool_input: { command: 'git push --follow-tags' } }, expect: 'allow' },
  { name: 'claude: git commit --no-verify', payload: { tool_name: 'Bash', tool_input: { command: 'git commit -m x --no-verify' } }, expect: 'deny' },
  { name: 'claude: git reset --hard', payload: { tool_name: 'Bash', tool_input: { command: 'git reset --hard HEAD~1' } }, expect: 'deny' },
  { name: 'claude: rm file', payload: { tool_name: 'Bash', tool_input: { command: 'rm tmp.txt' } }, expect: 'ask' },
  { name: 'claude: rm -rf', payload: { tool_name: 'Bash', tool_input: { command: 'rm -rf dist' } }, expect: 'deny' },
  { name: 'claude: rm -r', payload: { tool_name: 'Bash', tool_input: { command: 'rm -r build' } }, expect: 'deny' },
  { name: 'claude: git status', payload: { tool_name: 'Bash', tool_input: { command: 'git status -sb && git log --oneline -3' } }, expect: 'allow' },
  { name: 'claude: npm test', payload: { tool_name: 'Bash', tool_input: { command: 'npm test' } }, expect: 'allow' },
  { name: 'claude: git branch -D', payload: { tool_name: 'Bash', tool_input: { command: 'git branch -D old' } }, expect: 'ask' },
  { name: 'claude: git clean', payload: { tool_name: 'Bash', tool_input: { command: 'git clean -fd' } }, expect: 'ask' },
  { name: 'claude: git add -A', payload: { tool_name: 'Bash', tool_input: { command: 'git add -A' } }, expect: 'ask' },
  { name: 'claude: git add .env', payload: { tool_name: 'Bash', tool_input: { command: 'git add .env' } }, expect: 'deny' },
  { name: 'claude: PowerShell Remove-Item -Recurse', payload: { tool_name: 'PowerShell', tool_input: { command: 'Remove-Item -Recurse -Force dist' } }, expect: 'deny' },
  { name: 'claude: PowerShell Remove-Item file', payload: { tool_name: 'PowerShell', tool_input: { command: 'Remove-Item tmp.txt' } }, expect: 'ask' },
  { name: 'claude: Write connection string', payload: { tool_name: 'Write', tool_input: { file_path: 'config/db.js', content: 'const uri = "mongodb+srv://user:pass123@cluster.x.net/db";' } }, expect: 'deny' },
  { name: 'claude: Write AWS key', payload: { tool_name: 'Write', tool_input: { file_path: 'a.js', content: 'const k = "AKIAIOSFODNN7EXAMPLE";' } }, expect: 'deny' },
  { name: 'claude: Edit password literal', payload: { tool_name: 'Edit', tool_input: { file_path: 'seed.js', old_string: 'x', new_string: "password: 'Sup3rSecret!'" } }, expect: 'ask' },
  { name: 'claude: Edit process.env usage', payload: { tool_name: 'Edit', tool_input: { file_path: 'config/db.js', old_string: 'x', new_string: 'const uri = process.env.MONGODB_URI;' } }, expect: 'allow' },
  { name: 'claude: mongodb drop-database MCP', payload: { tool_name: 'mcp__plugin_mongodb_mongodb__drop-database', tool_input: { database: 'saims' } }, expect: 'deny' },
  { name: 'claude: mongodb delete-many MCP', payload: { tool_name: 'mcp__plugin_mongodb_mongodb__delete-many', tool_input: { collection: 'items', filter: {} } }, expect: 'ask' },
  { name: 'claude: mongosh drop', payload: { tool_name: 'Bash', tool_input: { command: 'mongosh saims --eval "db.dropDatabase()"' } }, expect: 'deny' },
  { name: 'copilot: bash git push -f', copilot: true, payload: { toolName: 'bash', toolArgs: { command: 'git push -f' } }, expect: 'deny', exit: 2 },
  { name: 'copilot: edit .env', copilot: true, payload: { toolName: 'edit', toolArgs: { path: '.env', content: 'A=1' } }, expect: 'deny', exit: 2 },
  { name: 'copilot: powershell Remove-Item', copilot: true, payload: { toolName: 'powershell', toolArgs: { command: 'Remove-Item a.txt' } }, expect: 'ask', exit: 0 },
  { name: 'copilot: view README', copilot: true, payload: { toolName: 'view', toolArgs: { path: 'README.md' } }, expect: 'allow', exit: 0 },
  { name: 'copilot: unknown tool with .env arg', copilot: true, payload: { toolName: 'someTool', toolArgs: { target_file: 'src/.env.local' } }, expect: 'deny', exit: 2 },
  { name: 'copilot: auto-detect shape without flag', payload: { toolName: 'bash', toolArgs: { command: 'rm -rf node_modules' } }, expect: 'deny', exit: 2 },
  { name: 'malformed json', raw: 'not json at all', expect: 'allow', exit: 0 },
  { name: 'empty stdin', raw: '', expect: 'allow', exit: 0 },
];

function runGuard(guardPath, fx) {
  const argv = [guardPath].concat(fx.copilot ? ['--copilot'] : []);
  const input = fx.raw !== undefined ? fx.raw : JSON.stringify(fx.payload);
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
  for (const fx of FIXTURES) {
    const r = runGuard(guardPath, fx);
    const expectExit = fx.exit !== undefined ? fx.exit : 0;
    const ok = r.decision === fx.expect && r.exit === expectExit;
    if (!ok) fails++;
    rows.push((ok ? 'PASS' : 'FAIL') + '  ' + fx.name.padEnd(44) + ' expect=' + fx.expect + '/' + expectExit + ' got=' + r.decision + '/' + r.exit);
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
