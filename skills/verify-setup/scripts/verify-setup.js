#!/usr/bin/env node
/*
 * verify-setup skill - verify-setup.js
 * Prove that what this plugin set up works: the computer, the agent-tools helpers and the scaffold in a project.
 * No dependencies. Prints JSON. Changes nothing in the project: the browser test runs in a temporary folder.
 *
 *   node verify-setup.js [<repo>] [--only computer,tools,scaffold]
 *
 * status: ok | warn (works, but something is missing) | fail (broken) | info (not set up, or not checkable)
 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const SKILLS = path.resolve(__dirname, '..', '..');
const { run, parseJson, lastLine } = require(path.join(SKILLS, 'update-plugins', 'scripts', 'update-plugins.js'));
const { doctor } = require(path.join(SKILLS, 'agent-scaffold', 'scripts', 'doctor.js'));

const PARTS = ['computer', 'tools', 'scaffold'];
// Project skill folders each AI tool reads; the same folders under the home directory hold user-wide skills.
const AGENTS = [
  { id: 'claude', label: 'Claude Code', cmd: 'claude', dirs: ['.claude/skills'] },
  { id: 'copilot', label: 'Copilot CLI', cmd: 'copilot', dirs: ['.agents/skills', '.github/skills'] },
  { id: 'cursor', label: 'Cursor CLI', cmd: 'cursor-agent', dirs: ['.cursor/skills', '.agents/skills', '.claude/skills'] },
  { id: 'agy', label: 'Antigravity CLI', cmd: 'agy', dirs: ['.agents/skills'] },
  { id: 'codex', label: 'Codex CLI', cmd: 'codex', dirs: ['.agents/skills'] },
];
const HOME = os.homedir();
const exists = (...p) => fs.existsSync(path.join(...p));

function read(p) {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch (e) {
    return '';
  }
}

async function computer(root) {
  const d = await doctor(root);
  return d.checks.filter((c) => c.status === 'warn' || c.status === 'fail')
    .map((c) => ({ name: c.label, status: c.status, detail: c.found || 'not found', fix: c.fix }))
    .concat({ name: 'Computer check', status: d.ready ? 'ok' : 'fail', detail: d.counts.ok + ' checks passed', fix: '' });
}

// ---------------------------------------------------------------- agent-tools helpers

// Which of the AI tools on this computer have the helper's skill, in the project or user-wide.
function skillRow(name, skill, root, agents, fixFor) {
  const without = agents.filter((a) => !a.dirs.some((d) => exists(root, d, skill, 'SKILL.md') || exists(HOME, d, skill, 'SKILL.md')));
  if (!agents.length) return { name, status: 'info', detail: 'no AI tool found on this computer', fix: '' };
  const has = agents.filter((a) => !without.includes(a)).map((a) => a.label);
  return {
    name,
    status: without.length ? 'warn' : 'ok',
    detail: 'has the skill: ' + (has.join(', ') || 'none') + (without.length ? '; does not: ' + without.map((a) => a.label).join(', ') : ''),
    fix: Array.from(new Set(without.map((a) => fixFor(a.id)))).join('  then  '),
  };
}

// Open a page served from this computer, so the test needs no internet, and read its title back.
async function browserTest() {
  const title = 'ai-kittle browser test';
  const server = http.createServer((q, s) => {
    s.setHeader('Content-Type', 'text/html');
    s.end('<!doctype html><title>' + title + '</title><button>Hello</button>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-setup-'));
  const session = '-s=verify' + process.pid;
  try {
    const r = await run('playwright-cli', [session, 'open', 'http://127.0.0.1:' + server.address().port], { cwd, timeout: 60000 });
    const good = r.ok && r.out.includes(title);
    return { name: 'Playwright CLI opens a page', status: good ? 'ok' : 'fail', detail: good ? 'browser started and read the page title' : lastLine(r), fix: good ? '' : 'playwright-cli install-browser' };
  } finally {
    await run('playwright-cli', [session, 'close'], { cwd, timeout: 20000 });
    server.close();
    try {
      fs.rmSync(cwd, { recursive: true, force: true });
    } catch (e) {
      // Temp cleanup is best effort.
    }
  }
}

async function playwright(root, agents) {
  const v = await run('playwright-cli', ['--version'], { timeout: 20000 });
  if (!v.ok) return [{ name: 'Playwright CLI', status: 'info', detail: 'not installed', fix: '' }];
  return [
    { name: 'Playwright CLI', status: 'ok', detail: v.out.split(/\r?\n/)[0], fix: '' },
    await browserTest(),
    skillRow('Playwright skill', 'playwright-cli', root, agents, (id) => 'playwright-cli install --skills' + (id === 'claude' ? '' : '=agents')),
  ];
}

async function context7(root, agents) {
  const v = await run('ctx7', ['--version'], { timeout: 20000 });
  if (!v.ok) return [{ name: 'Context7 CLI', status: 'info', detail: 'not installed', fix: '' }];
  const r = await run('ctx7', ['library', 'react'], { timeout: 45000 });
  const good = r.ok && r.out.includes('/reactjs/react.dev');
  // Copilot, Antigravity and Codex read the same files, so one setup serves all three.
  const flag = { claude: 'claude', cursor: 'cursor', copilot: 'codex', agy: 'codex', codex: 'codex' };
  const skill = skillRow('Context7 skill', 'find-docs', root, agents, (id) => 'ctx7 setup --cli --' + flag[id] + ' --project');
  if (skill.fix) skill.fix = 'ctx7 login  then  ' + skill.fix;
  return [
    { name: 'Context7 CLI', status: 'ok', detail: v.out.split(/\r?\n/)[0], fix: '' },
    { name: 'Context7 CLI finds a library', status: good ? 'ok' : 'fail', detail: good ? 'found the React docs' : lastLine(r), fix: good ? '' : 'Check the internet connection. For a rate limit message: ctx7 login' },
    skill,
  ];
}

async function caveman(root, agents) {
  const found = [];
  const off = [];
  for (const a of agents) {
    if (a.id === 'claude') {
      const list = parseJson((await run('claude', ['plugin', 'list', '--json'], { timeout: 60000 })).out);
      const p = (Array.isArray(list) ? list : []).filter((x) => /^caveman@/.test(x.id) && (!x.projectPath || path.resolve(x.projectPath) === root));
      if (p.some((x) => x.enabled !== false)) found.push(a.label);
      else if (p.length) off.push(a.label);
    } else if (a.id === 'agy') {
      if (/caveman/.test((await run('agy', ['plugin', 'list'], { timeout: 30000 })).out)) found.push(a.label);
    } else {
      const base = { copilot: process.env.COPILOT_HOME || path.join(HOME, '.copilot'), cursor: path.join(HOME, '.cursor'), codex: process.env.CODEX_HOME || path.join(HOME, '.codex') }[a.id];
      if (exists(base, 'caveman')) found.push(a.label);
    }
  }
  if (!found.length && !off.length) return [{ name: 'Caveman', status: 'info', detail: 'not installed', fix: '' }];
  return [{ name: 'Caveman', status: found.length ? 'ok' : 'warn', detail: (found.length ? 'on in: ' + found.join(', ') : '') + (off.length ? (found.length ? '; ' : '') + 'installed but turned off in: ' + off.join(', ') : ''), fix: found.length ? '' : 'claude plugin enable caveman@caveman' }];
}

async function tools(root) {
  const seen = await Promise.all(AGENTS.map(async (a) => (await run(a.cmd, ['--version'], { timeout: 20000 })).ok));
  const agents = AGENTS.filter((a, i) => seen[i]);
  return [].concat(...(await Promise.all([playwright(root, agents), context7(root, agents), caveman(root, agents)])));
}

// ---------------------------------------------------------------- the scaffold in this project

async function scaffold(root) {
  if (!exists(root, '.claude', 'hooks', 'guard.js')) {
    return [{ name: 'Project scaffold', status: 'info', detail: 'this folder was not set up with agent-scaffold', fix: '' }];
  }
  const r = await run(process.execPath, [path.join(SKILLS, 'agent-scaffold', 'scripts', 'verify.js'), root], { shell: false, timeout: 120000 });
  const lines = r.out.split(/\r?\n/);
  const failed = lines.filter((l) => /^FAIL/.test(l)).map((l) => l.replace(/^FAIL\s+/, ''));
  const passed = lines.filter((l) => /^PASS/.test(l)).length;
  const rows = failed.map((f) => ({ name: 'Scaffold: ' + f, status: 'fail', detail: '', fix: '' }));
  if (r.ok || failed.length) rows.unshift({ name: 'Safety guard and files', status: failed.length ? 'fail' : 'ok', detail: passed + ' checks passed, ' + failed.length + ' failed', fix: failed.length ? 'Run the update skill\'s refresh step; for a missing file, run agent-scaffold again.' : '' });
  else rows.push({ name: 'Safety guard and files', status: 'fail', detail: lastLine(r), fix: '' });

  // Notes the scaffold left for the AI to complete: placeholders and its own "agent-scaffold:" comments.
  const files = ['AGENTS.md', 'CLAUDE.md', '.claude/rules/tech-stack.md', '.claude/rules/design-notes.md', '.claude/rules/requirements.md'];
  const drafts = files.filter((f) => /\{\{[A-Z0-9_]+\}\}|<!-- agent-scaffold:/.test(read(path.join(root, f))));
  rows.push({ name: 'Project notes complete', status: drafts.length ? 'warn' : 'ok', detail: drafts.length ? 'still drafts: ' + drafts.join(', ') : 'no placeholders left', fix: drafts.length ? 'Run agent-scaffold again without --fast to complete them.' : '' });
  const pending = lines.filter((l) => /\.generated\.[a-z]+$/i.test(l)).map((l) => l.trim());
  if (pending.length) rows.push({ name: 'Files waiting for a merge', status: 'warn', detail: pending.join(', '), fix: 'Compare each with the original, keep what you want, then delete the .generated file.' });
  return rows;
}

// ---------------------------------------------------------------- main

async function main() {
  const argv = process.argv.slice(2);
  let only = PARTS;
  let repo = '.';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') only = String(argv[++i] || '').split(',').filter(Boolean);
    else repo = argv[i];
  }
  const root = path.resolve(repo);
  if (!only.length || only.some((o) => !PARTS.includes(o)) || !fs.existsSync(root)) {
    process.stderr.write('usage: verify-setup.js [<repo>] [--only computer,tools,scaffold]\n');
    process.exit(1);
  }
  const run1 = { computer, tools, scaffold };
  const results = await Promise.all(only.map((o) => run1[o](root).catch((e) => [{ name: o, status: 'fail', detail: e.message, fix: '' }])));
  const parts = {};
  only.forEach((o, i) => { parts[o] = results[i]; });
  const count = (s) => [].concat(...results).filter((c) => c.status === s).length;
  process.stdout.write(JSON.stringify({ working: count('fail') === 0, counts: { ok: count('ok'), warn: count('warn'), fail: count('fail'), info: count('info') }, root: root.replace(/\\/g, '/'), parts }, null, 2) + '\n');
}

main().catch((e) => {
  process.stderr.write('verify-setup.js error: ' + e.message + '\n');
  process.exit(1);
});
