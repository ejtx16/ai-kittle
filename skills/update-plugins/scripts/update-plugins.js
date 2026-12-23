#!/usr/bin/env node
/*
 * update-plugins skill - update-plugins.js
 * Update every plugin installed in Claude Code, Copilot CLI and Codex CLI, plus the agent-tools helper CLIs.
 * No dependencies. Prints JSON.
 *
 *   node update-plugins.js check  [--tools <list>] [--only <list>]   what is installed; changes nothing
 *   node update-plugins.js update [--tools <list>] [--only <list>]   update it, then read the versions back
 *
 *   --tools  comma list of claude, copilot, codex, helpers (default: all)
 *   --only   comma list of names, for example sentry,mongodb or playwright-cli
 */
'use strict';

const fs = require('fs');
const { spawn } = require('child_process');

const WIN = process.platform === 'win32';
const TOOLS = ['claude', 'copilot', 'codex', 'helpers'];
const HELPERS = [
  { name: 'playwright-cli', pkg: '@playwright/cli' },
  { name: 'ctx7', pkg: 'ctx7' },
];
// Names reach a shell on Windows (the CLIs are .cmd shims), so only plain ones are passed on.
const SAFE = /^[\w.@/-]+$/;

function parseArgs(argv) {
  const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
  const out = { cmd: argv[0], tools: TOOLS, only: [], bad: [] };
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--tools') out.tools = list(argv[++i]);
    else if (argv[i] === '--only') out.only = list(argv[++i]);
    else out.bad.push(argv[i]);
  }
  out.bad = out.bad.concat(out.tools.filter((t) => !TOOLS.includes(t)));
  return out;
}

function run(cmd, args, opts) {
  const o = Object.assign({ timeout: 180000 }, opts || {});
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    const child = spawn(cmd, args, { shell: o.shell === undefined ? WIN : o.shell, cwd: o.cwd, timeout: o.timeout, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => resolve({ ok: false, out: '', err: e.message }));
    child.on('close', (code) => resolve({ ok: code === 0, out: out.trim(), err: err.trim() || (code === null ? 'timed out' : '') }));
  });
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    const i = String(text).search(/[[{]/);
    try {
      return i >= 0 ? JSON.parse(text.slice(i)) : null;
    } catch (e2) {
      return null;
    }
  }
}

function lastLine(r) {
  const lines = (r.err || r.out || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1].slice(0, 300) : 'no message';
}

function wanted(only, name) {
  return !only.length || only.includes(name) || only.includes(name.split('@')[0]);
}

const present = async (cmd) => (await run(cmd, ['--version'], { timeout: 20000 })).ok;

// ---------------------------------------------------------------- what is installed

async function listClaude() {
  if (!(await present('claude'))) return { tool: 'claude', present: false, items: [] };
  const all = parseJson((await run('claude', ['plugin', 'list', '--json'], { timeout: 60000 })).out);
  if (!Array.isArray(all)) return { tool: 'claude', present: true, error: 'could not read the plugin list', items: [] };
  const items = all.filter((x) => x.scope !== 'builtin' && !/@builtin$/.test(x.id)).map((x) => {
    const it = { name: x.id, scope: x.scope || 'user', project: x.projectPath || '', version: x.version || '', enabled: x.enabled !== false };
    if (it.scope === 'synced' || /@synced$/.test(it.name)) it.skip = 'synced from claude.ai; it updates itself';
    else if (it.scope === 'managed') it.skip = 'installed by your organization; ask your admin';
    else if ((it.scope === 'project' || it.scope === 'local') && !fs.existsSync(it.project)) it.skip = 'project folder no longer exists';
    else if (!SAFE.test(it.name) || !it.name.includes('@')) it.skip = 'unusual name; update it by hand';
    return it;
  });
  return { tool: 'claude', present: true, items };
}

async function listCopilot() {
  if (!(await present('copilot'))) return { tool: 'copilot', present: false, items: [] };
  const all = parseJson((await run('copilot', ['plugin', 'list', '--json'], { timeout: 60000 })).out);
  if (!Array.isArray(all)) return { tool: 'copilot', present: true, error: 'could not read the plugin list', items: [] };
  const items = all.filter((x) => x.source !== 'builtin').map((x) => {
    const it = { name: x.marketplace ? x.name + '@' + x.marketplace : x.name, scope: 'user', project: '', version: x.version || '', enabled: x.enabled !== false };
    if (!SAFE.test(it.name)) it.skip = 'unusual name; update it by hand';
    return it;
  });
  return { tool: 'copilot', present: true, items };
}

// Codex updates a whole marketplace at a time, and its plugins with it. Marketplaces it ships itself are left out.
async function listCodex() {
  if (!(await present('codex'))) return { tool: 'codex', present: false, items: [] };
  const r = await run('codex', ['plugin', 'marketplace', 'list'], { timeout: 60000 });
  if (!r.ok) return { tool: 'codex', present: true, error: 'could not read the marketplace list: ' + lastLine(r), items: [] };
  const items = r.out.split(/\r?\n/).map((l) => l.trim().split(/\s+/)[0]).filter((n) => SAFE.test(n) && !/^(openai-|MARKETPLACE$)/.test(n))
    .map((n) => ({ name: n, scope: 'marketplace', project: '', version: '', enabled: true }));
  return { tool: 'codex', present: true, items };
}

async function listHelpers() {
  const g = parseJson((await run('npm', ['ls', '-g', '--json', '--depth=0'], { timeout: 60000 })).out);
  if (!g) return { tool: 'helpers', present: false, items: [] };
  const deps = g.dependencies || {};
  const items = await Promise.all(HELPERS.filter((h) => deps[h.pkg]).map(async (h) => {
    const v = await run('npm', ['view', h.pkg, 'version'], { timeout: 30000 });
    return { name: h.name, pkg: h.pkg, scope: 'computer', project: '', version: deps[h.pkg].version || '', latest: v.ok ? v.out : '', enabled: true };
  }));
  return { tool: 'helpers', present: true, items };
}

const LIST = { claude: listClaude, copilot: listCopilot, codex: listCodex, helpers: listHelpers };

async function check(args) {
  const tools = await Promise.all(args.tools.map((t) => LIST[t]()));
  for (const t of tools) t.items = t.items.filter((i) => wanted(args.only, i.name));
  const names = [].concat(...tools.map((t) => t.items.map((i) => i.name)));
  return { tools, notFound: args.only.filter((o) => !names.some((n) => wanted([o], n))) };
}

// ---------------------------------------------------------------- update

// Refresh each marketplace once; returns the ones that failed, with the message.
async function refreshCatalogs(cli, items) {
  const failed = {};
  for (const m of new Set(items.filter((i) => i.name.includes('@')).map((i) => i.name.split('@').pop()))) {
    const r = await run(cli, ['plugin', 'marketplace', 'update', m]);
    if (!r.ok) failed[m] = 'catalog refresh failed: ' + lastLine(r);
  }
  return failed;
}

async function updateTool(t) {
  const rows = t.items.map((i) => ({ tool: t.tool, name: i.name, scope: i.scope, project: i.project, before: i.version, after: '', status: i.skip ? 'skipped' : 'pending', message: i.skip || '' }));
  const todo = t.items.map((item, k) => ({ item, row: rows[k] })).filter((x) => !x.item.skip);
  const failed = t.tool === 'claude' || t.tool === 'copilot' ? await refreshCatalogs(t.tool, todo.map((x) => x.item)) : {};
  // One at a time inside a tool: its commands write the same files.
  for (const { item, row } of todo) {
    const market = item.name.includes('@') ? item.name.split('@').pop() : '';
    if (failed[market]) {
      row.status = 'failed';
      row.message = failed[market];
      continue;
    }
    if (t.tool === 'helpers' && item.latest && item.latest === item.version) {
      row.status = 'done';
      continue;
    }
    let r;
    if (t.tool === 'claude') r = await run('claude', ['plugin', 'update', item.name, '--scope', item.scope], { cwd: item.project || undefined });
    else if (t.tool === 'copilot') r = await run('copilot', ['plugin', 'update', item.name]);
    else if (t.tool === 'codex') r = await run('codex', ['plugin', 'marketplace', 'upgrade', item.name]);
    else r = await run('npm', ['install', '-g', item.pkg + '@latest']);
    row.status = r.ok ? 'done' : 'failed';
    row.message = r.ok && t.tool !== 'codex' ? '' : lastLine(r);
  }
  return rows;
}

async function update(args) {
  const before = await check(args);
  const rows = [].concat(...(await Promise.all(before.tools.map(updateTool))));
  // Read the versions back, so the report says what is installed now rather than what was asked for.
  const after = await check(args);
  for (const row of rows) {
    if (row.status === 'skipped') continue;
    const t = after.tools.find((x) => x.tool === row.tool);
    const i = t.items.find((x) => x.name === row.name && x.scope === row.scope && x.project === row.project);
    row.after = i ? i.version : '';
    if (row.status !== 'done') continue;
    if (row.tool === 'codex') row.status = 'refreshed';
    else if (!row.after) row.status = 'unknown';
    else row.status = row.after === row.before ? 'already the latest' : 'updated';
  }
  const changed = (tool) => rows.some((r) => r.tool === tool && (r.status === 'updated' || r.status === 'refreshed'));
  const next = [];
  if (changed('claude')) next.push('Claude Code: type /reload-plugins, or quit and start claude again.');
  if (changed('copilot')) next.push('Copilot CLI: type /exit, then start copilot again.');
  if (changed('codex')) next.push('Codex CLI: quit and start codex again.');
  if (rows.some((r) => r.name === 'playwright-cli' && r.status === 'updated')) next.push('Playwright CLI: in each project that has its agent skill, install the skill again so it matches the new version.');
  return { missing: before.tools.filter((t) => !t.present).map((t) => t.tool), errors: before.tools.filter((t) => t.error).map((t) => t.tool + ': ' + t.error), notFound: before.notFound, rows, next };
}

// ---------------------------------------------------------------- main

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!['check', 'update'].includes(args.cmd) || args.bad.length || !args.tools.length) {
    process.stderr.write((args.bad.length ? 'unknown: ' + args.bad.join(', ') + '\n' : '') + 'usage: update-plugins.js <check|update> [--tools claude,copilot,codex,helpers] [--only name,...]\n');
    process.exit(1);
  }
  process.stdout.write(JSON.stringify(args.cmd === 'check' ? await check(args) : await update(args), null, 2) + '\n');
}

module.exports = { run, parseJson, lastLine };

if (require.main === module) {
  main().catch((e) => {
    process.stderr.write('update-plugins.js error: ' + e.message + '\n');
    process.exit(1);
  });
}
