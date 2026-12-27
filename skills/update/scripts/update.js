#!/usr/bin/env node
/*
 * update skill - update.js
 * Update this plugin in Claude Code and GitHub Copilot CLI, then bring a scaffolded project's guard files up to date.
 * No dependencies. Prints JSON.
 *
 *   node update.js doctor  [<repo>]                               does this computer have what the plugin needs (Node.js,
 *                                                                 git, Claude Code / Copilot CLI, Git Bash, PowerShell policy, ...)
 *   node update.js check   [--tools both|claude|copilot]          doctor, plus what is installed and what is new; changes nothing
 *   node update.js update  [--tools both|claude|copilot]          refresh the catalog, update every install
 *   node update.js refresh [<repo>] [--dry-run] [--no-cli]        after a restart: copy the new guard hooks into a
 *                                                                 scaffolded project, for every AI tool set up there
 *                                                                 (Claude Code, Copilot, Cursor, Antigravity, Codex)
 *
 * Names and versions come from this plugin's own manifests, so a rebranded copy updates itself under its new name.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const PLUGIN_ROOT = path.resolve(__dirname, '..', '..', '..');
const SCAFFOLD_DIR = path.join(PLUGIN_ROOT, 'skills', 'agent-scaffold');
const HOOK_SCRIPTS = ['guard.js', 'prompt-guard.js', 'activity-logger.js', 'package.json'];
const { doctor } = require(path.join(SCAFFOLD_DIR, 'scripts', 'doctor.js'));
const { TOOLS, scaffoldedTools } = require(path.join(SCAFFOLD_DIR, 'scripts', 'scaffold.js'));

function readJson(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return null;
  }
}

function plugin() {
  const manifest = readJson(path.join(PLUGIN_ROOT, 'plugin.json')) || readJson(path.join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json')) || {};
  const market = readJson(path.join(PLUGIN_ROOT, '.claude-plugin', 'marketplace.json')) || readJson(path.join(PLUGIN_ROOT, '.github', 'plugin', 'marketplace.json')) || {};
  const name = manifest.name || 'ai-kittle';
  return { name, marketplace: market.name || name, version: manifest.version || '' };
}

function parseArgs(argv) {
  const out = { _: [], tools: 'both', dryRun: false, noCli: false, noDoctor: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tools') out.tools = argv[++i] || 'both';
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--no-cli') out.noCli = true;
    else if (a === '--no-doctor') out.noDoctor = true;
    else out._.push(a);
  }
  if (!['both', 'claude', 'copilot'].includes(out.tools)) out.tools = 'both';
  return out;
}

// Run a CLI. On Windows claude and copilot are .cmd shims, which need a shell.
function run(cmd, args, opts) {
  const r = spawnSync(cmd, args, Object.assign({ shell: process.platform === 'win32', encoding: 'utf8', timeout: 180000, windowsHide: true }, opts || {}));
  return { ok: r.status === 0, status: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() || (r.error ? r.error.message : '') };
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    const i = text.search(/[[{]/);
    try {
      return i >= 0 ? JSON.parse(text.slice(i)) : null;
    } catch (e2) {
      return null;
    }
  }
}

function newer(a, b) {
  const pa = String(a || '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}

function lastLine(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1].slice(0, 300) : '';
}

// ---------------------------------------------------------------- what is installed

function claudeState(p) {
  const v = run('claude', ['--version'], { timeout: 20000 });
  if (!v.ok) return { tool: 'claude', present: false };
  const id = p.name + '@' + p.marketplace;
  const list = parseJson(run('claude', ['plugin', 'list', '--json'], { timeout: 60000 }).out);
  const all = Array.isArray(list) ? list : list && Array.isArray(list.installed) ? list.installed : [];
  const installs = all.filter((x) => x.id === id).map((x) => ({ scope: x.scope || 'user', version: x.version || '', project: x.projectPath || '', enabled: x.enabled !== false }));
  const markets = parseJson(run('claude', ['plugin', 'marketplace', 'list', '--json'], { timeout: 60000 }).out);
  const m = (Array.isArray(markets) ? markets : []).find((x) => x.name === p.marketplace) || {};
  return { tool: 'claude', present: true, cliVersion: (v.out.split(/\r?\n/)[0] || '').trim(), id, installs, repo: m.repo || '', marketplaceDir: m.installLocation || '' };
}

function copilotState(p) {
  const v = run('copilot', ['--version'], { timeout: 20000 });
  if (!v.ok) return { tool: 'copilot', present: false };
  const id = p.name + '@' + p.marketplace;
  const list = parseJson(run('copilot', ['plugin', 'list', '--json'], { timeout: 60000 }).out);
  const installs = (Array.isArray(list) ? list : [])
    .filter((x) => x.name === p.name && (!x.marketplace || x.marketplace === p.marketplace) && x.source !== 'builtin')
    .map((x) => ({ scope: 'user', version: x.version || '', project: '', enabled: x.enabled !== false }));
  const markets = parseJson(run('copilot', ['plugin', 'marketplace', 'list', '--json'], { timeout: 60000 }).out);
  const m = (Array.isArray(markets) ? markets : []).find((x) => x.name === p.marketplace) || {};
  const repo = (/GitHub:\s*(\S+)/i.exec(String(m.source || '')) || [])[1] || '';
  return { tool: 'copilot', present: true, cliVersion: (v.out.split(/\r?\n/)[0] || '').trim(), id, installs, repo };
}

// Latest published version: the plugin.json at the head of the marketplace repository.
async function latestVersion(repo) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '') || typeof fetch !== 'function') return '';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch('https://raw.githubusercontent.com/' + repo + '/HEAD/plugin.json', { signal: ctrl.signal });
    if (!res.ok) return '';
    const j = await res.json();
    return typeof j.version === 'string' ? j.version : '';
  } catch (e) {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

function installHint(tool, p, repo) {
  const source = repo || '<owner>/<repo>';
  if (tool === 'claude') return 'claude plugin install ' + p.name + ' --marketplace ' + source + ' --scope project   (run inside your project folder)';
  return 'copilot plugin marketplace add ' + source + '  then  copilot plugin install ' + p.name + '@' + p.marketplace;
}

function wanted(args) {
  return { claude: args.tools !== 'copilot', copilot: args.tools !== 'claude' };
}

async function check(args) {
  const p = plugin();
  const w = wanted(args);
  const tools = [];
  if (w.claude) tools.push(claudeState(p));
  if (w.copilot) tools.push(copilotState(p));
  const repo = (tools.find((t) => t.repo) || {}).repo || '';
  const latest = await latestVersion(repo);
  for (const t of tools) {
    if (!t.present) continue;
    if (!t.installs.length) t.hint = installHint(t.tool, p, t.repo || repo);
    for (const i of t.installs) i.status = !latest ? 'unknown' : newer(latest, i.version) ? 'update available' : 'up to date';
  }
  const env = args.noDoctor ? null : await doctor('.');
  return { plugin: p.name, running: p.version, latest, source: repo, env, tools };
}

// ---------------------------------------------------------------- update

async function update(args) {
  const before = await check(args);
  // Nothing to update with when the computer is missing what the tools need: report that instead.
  if (before.env && !before.env.ready) return { plugin: before.plugin, env: before.env, rows: [], restart: false, next: ['Fix the failed checks in env, then run the update again.'] };
  const p = plugin();
  const rows = [];
  for (const t of before.tools) {
    if (!t.present) {
      rows.push({ tool: t.tool, scope: '-', project: '', before: '', after: '', status: 'not on this computer' });
      continue;
    }
    if (!t.installs.length) {
      rows.push({ tool: t.tool, scope: '-', project: '', before: '', after: '', status: 'plugin not installed', hint: t.hint });
      continue;
    }
    const cli = t.tool;
    const refresh = run(cli, ['plugin', 'marketplace', 'update', p.marketplace]);
    if (!refresh.ok) {
      for (const i of t.installs) rows.push({ tool: cli, scope: i.scope, project: i.project, before: i.version, after: i.version, status: 'failed', message: 'catalog refresh failed: ' + lastLine(refresh.err || refresh.out) });
      continue;
    }
    if (cli === 'claude') {
      for (const i of t.installs) {
        if (i.scope === 'managed') {
          rows.push({ tool: cli, scope: i.scope, project: i.project, before: i.version, after: i.version, status: 'skipped', message: 'installed by your organization; ask your admin' });
          continue;
        }
        const cwd = i.project && fs.existsSync(i.project) ? i.project : undefined;
        if ((i.scope === 'project' || i.scope === 'local') && !cwd) {
          rows.push({ tool: cli, scope: i.scope, project: i.project, before: i.version, after: i.version, status: 'skipped', message: 'project folder no longer exists' });
          continue;
        }
        const r = run('claude', ['plugin', 'update', t.id, '--scope', i.scope], { cwd });
        rows.push({ tool: cli, scope: i.scope, project: i.project, before: i.version, after: '', status: r.ok ? 'done' : 'failed', message: lastLine(r.ok ? r.out : r.err || r.out) });
      }
    } else {
      const r = run('copilot', ['plugin', 'update', t.id]);
      for (const i of t.installs) rows.push({ tool: cli, scope: i.scope, project: '', before: i.version, after: '', status: r.ok ? 'done' : 'failed', message: lastLine(r.ok ? r.out : r.err || r.out) });
    }
  }
  // Read the versions back, so the report says what is installed now rather than what was asked for.
  const after = await check(Object.assign({}, args, { noDoctor: true }));
  for (const row of rows) {
    if (row.status !== 'done') continue;
    const t = after.tools.find((x) => x.tool === row.tool) || { installs: [] };
    const i = t.installs.find((x) => x.scope === row.scope && (x.project || '') === (row.project || '')) || t.installs[0];
    row.after = i ? i.version : '';
    row.status = newer(row.after, row.before) ? 'updated' : 'already the latest';
  }
  const changed = rows.some((r) => r.status === 'updated');
  return {
    plugin: p.name,
    latest: after.latest,
    rows,
    restart: changed,
    next: changed
      ? ['Claude Code: type /reload-plugins, or quit and start claude again.', 'Copilot CLI: type /exit, then start copilot again.', 'Then, in each project set up with agent-scaffold, run the refresh step so its guard files get the new version.']
      : [],
  };
}

// ---------------------------------------------------------------- refresh a project

function isScaffoldFile(abs) {
  try {
    return /agent-scaffold/.test(fs.readFileSync(abs, 'utf8').split('\n').slice(0, 6).join('\n'));
  } catch (e) {
    return false;
  }
}

function refresh(args) {
  const p = plugin();
  const root = path.resolve(args._[1] || '.');
  const actions = [];
  // The copy of this script that runs must be the new one: a session started before the update still points at the old copy.
  if (!args.noCli) {
    const installed = [claudeState(p), copilotState(p)].filter((t) => t.present).reduce((acc, t) => acc.concat(t.installs.map((i) => i.version)), []);
    const top = installed.reduce((a, v) => (newer(v, a) ? v : a), p.version);
    if (newer(top, p.version)) {
      return { status: 'restart needed', running: p.version, installed: top, message: 'This session still runs version ' + p.version + '. Restart claude or copilot, then run the refresh again.' };
    }
  }
  if (!fs.existsSync(path.join(root, '.claude', 'hooks', 'guard.js'))) {
    return { status: 'not scaffolded', root: root.replace(/\\/g, '/'), message: 'No guard here. Set the project up first with the agent-scaffold skill.' };
  }
  const ids = scaffoldedTools(root);
  const write = (rel, content) => {
    const abs = path.join(root, rel);
    if (!args.dryRun) {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
  };

  // Hook scripts: replace the ones the scaffold wrote; a script someone rewrote gets the new copy beside it.
  for (const f of HOOK_SCRIPTS) {
    const rel = '.claude/hooks/' + f;
    const abs = path.join(root, rel);
    const fresh = fs.readFileSync(path.join(SCAFFOLD_DIR, 'assets', 'hooks', f), 'utf8');
    const current = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    if (current === fresh) actions.push({ file: rel, action: 'unchanged' });
    else if (current === null || isScaffoldFile(abs)) {
      write(rel, fresh);
      actions.push({ file: rel, action: current === null ? 'written' : 'updated' });
    } else {
      write(rel.replace(/\.(js|json)$/, '.generated.$1'), fresh);
      actions.push({ file: rel, action: 'generated', note: 'your own version was kept; compare it with ' + rel.replace(/\.(js|json)$/, '.generated.$1') });
    }
  }

  // Copilot wiring: the scaffold's own file is replaced; a hand-made one is left alone.
  if (ids.includes('copilot')) {
    const rel = TOOLS.copilot.wiring;
    const abs = path.join(root, rel);
    const fresh = fs.readFileSync(path.join(SCAFFOLD_DIR, 'assets', 'hooks', TOOLS.copilot.asset), 'utf8');
    const current = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    if (current === fresh) actions.push({ file: rel, action: 'unchanged' });
    else if (current === null || current.includes('.claude/hooks/guard.js')) {
      write(rel, fresh);
      actions.push({ file: rel, action: current === null ? 'written' : 'updated' });
    } else actions.push({ file: rel, action: 'skipped', note: 'not written by agent-scaffold' });
  }

  const flags = args.dryRun ? ['--dry-run'] : [];
  const scaffold = (cmd, tools) => {
    const r = spawnSync(process.execPath, [path.join(SCAFFOLD_DIR, 'scripts', 'scaffold.js'), cmd, root, '--tools', tools.join(',')].concat(flags), { encoding: 'utf8', timeout: 60000 });
    return { rows: parseJson(r.stdout || '') || [], err: lastLine(r.stderr) };
  };
  // The other wiring files also hold the user's own rules and hooks: the scaffold merges into them.
  const merged = ids.filter((id) => id !== 'copilot');
  if (merged.length) {
    const res = scaffold('hooks', merged);
    for (const id of merged) {
      const s = res.rows.find((x) => x.target === TOOLS[id].wiring);
      actions.push({ file: TOOLS[id].wiring, action: s ? s.action.replace(/^dry-run:/, '') : 'failed', note: s ? s.note || '' : res.err });
    }
  }
  // The decision log, for a project set up before the scaffold had one. An existing log is never changed.
  for (const x of scaffold('adr', ids).rows) actions.push({ file: x.target, action: x.action.replace(/^dry-run:/, '') });
  // Copies of the rules and skills in the folders the other tools read.
  if (ids.some((id) => TOOLS[id].rules || TOOLS[id].skills)) {
    for (const x of scaffold('mirror', ids).rows) {
      if (x.action === 'unchanged' || x.action === 'missing') continue;
      actions.push({ file: x.target, action: x.action.replace(/^dry-run:/, '') });
    }
  }
  const next = ['Restart your AI tools in this folder so the new hooks load.'];
  const codexChanged = actions.some((a) => a.file === TOOLS.codex.wiring && !/^(unchanged|failed)$/.test(a.action));
  if (codexChanged) next.push('Codex CLI: type /hooks and approve the changed hooks; until then Codex skips them.');
  next.push('Commit the changed files (.claude/ and the folders of your other tools) so your teammates get them too.');
  return {
    status: args.dryRun ? 'dry run' : 'done',
    root: root.replace(/\\/g, '/'),
    version: p.version,
    tools: ids,
    actions,
    next: args.dryRun ? [] : next,
  };
}

// ---------------------------------------------------------------- main

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  let out;
  if (cmd === 'doctor') out = await doctor(args._[1] || '.');
  else if (cmd === 'check') out = await check(args);
  else if (cmd === 'update') out = await update(args);
  else if (cmd === 'refresh') out = refresh(args);
  else {
    process.stderr.write('usage: update.js <doctor|check|update|refresh> [--tools both|claude|copilot] (see file header)\n');
    process.exit(1);
  }
  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
}

main().catch((e) => {
  process.stderr.write('update.js error: ' + e.message + '\n');
  process.exit(1);
});
