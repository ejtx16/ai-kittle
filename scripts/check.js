#!/usr/bin/env node
/*
 * check.js - the one command to run after any change to this plugin. No dependencies.
 *
 *   node scripts/check.js            everything
 *   node scripts/check.js --list     every check, including the ones that passed
 *
 * Skills and scripts are found by looking in the folders, so a new skill is checked without editing this file:
 *   - verify.js --self, every part (its parts run side by side)
 *   - every script parses, every skill has a README and a row in the main README
 *   - every file a skill, README or doc points to exists
 *   - rebrand.js on a temporary copy leaves no trace of the old name
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SKILLS = path.join(ROOT, 'skills');
const VERIFY = path.join(SKILLS, 'agent-scaffold', 'scripts', 'verify.js');
const JOBS = 4;
const SKIP_DIRS = new Set(['.git', 'node_modules']);

const read = (p) => fs.readFileSync(p, 'utf8');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (!e.isDirectory()) out.push(full);
    else if (!SKIP_DIRS.has(e.name)) walk(full, out);
  }
  return out;
}

function node(args) {
  return new Promise((resolve) => {
    let out = '';
    const child = spawn(process.execPath, args, { cwd: ROOT, timeout: 180000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => resolve({ ok: false, out: e.message }));
    child.on('close', (code) => resolve({ ok: code === 0, out: out.trim() }));
  });
}

const result = (problems, label) => ({ label, problems: problems.filter(Boolean) });

// ---------------------------------------------------------------- file checks

function checkSkills() {
  const main = read(path.join(ROOT, 'README.md'));
  return fs.readdirSync(SKILLS).filter((n) => fs.statSync(path.join(SKILLS, n)).isDirectory()).map((n) => result([
    !fs.existsSync(path.join(SKILLS, n, 'SKILL.md')) && 'SKILL.md is missing',
    !fs.existsSync(path.join(SKILLS, n, 'README.md')) && 'README.md is missing',
    !main.includes('](skills/' + n + '/README.md)') && 'no row in the skills table of README.md',
    main.split('\n').some((l) => l.includes('](skills/' + n + '/README.md)') && /\bTODO\b/.test(l)) && 'its row in README.md still has a TODO',
    ...['SKILL.md', 'README.md'].filter((f) => fs.existsSync(path.join(SKILLS, n, f)) && /\bTODO\b/.test(read(path.join(SKILLS, n, f)))).map((f) => f + ' still has a TODO'),
  ], 'skill ' + n));
}

// Relative markdown links, and the `<SKILL_DIR>/...`, `references/...` and `scripts/...` paths a skill tells the AI to open.
function checkLinks(files) {
  return files.filter((f) => f.endsWith('.md') && !rel(f).includes('/assets/')).map((f) => {
    const text = read(f);
    const missing = [];
    const need = (base, target) => {
      if (!fs.existsSync(path.resolve(base, target))) missing.push('points to a missing file: ' + target);
    };
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split('#')[0];
      if (target && !/^[a-z]+:/i.test(target)) need(path.dirname(f), target);
    }
    const inSkill = /^skills\/([^/]+)\//.exec(rel(f));
    if (inSkill) {
      const dir = path.join(SKILLS, inSkill[1]);
      for (const m of text.matchAll(/<SKILL_DIR>\/([\w./-]*\w)/g)) need(dir, m[1]);
      if (path.basename(f) === 'SKILL.md') for (const m of text.matchAll(/`((?:references|scripts)\/[\w./-]+\.\w+)`/g)) need(dir, m[1]);
    }
    return result([...new Set(missing)], 'links in ' + rel(f));
  });
}

// ---------------------------------------------------------------- checks that run a script

async function checkSyntax(file) {
  const r = await node(['--check', file]);
  return [result([!r.ok && r.out.split(/\r?\n/).slice(0, 5).join(' ')], 'syntax of ' + rel(file))];
}

async function checkPart(part) {
  const r = await node([VERIFY, '--self', part]);
  const failed = r.out.split(/\r?\n/).filter((l) => /^FAIL/.test(l)).map((l) => l.replace(/^FAIL\s+/, ''));
  if (!r.ok && !failed.length) failed.push(r.out.slice(-300) || 'stopped without a message');
  return [result(failed, 'self-test: ' + part)];
}

async function checkRebrand() {
  const label = 'rebrand to another name';
  const old = JSON.parse(read(path.join(ROOT, 'brand.json'))).name;
  const name = old === 'rebrand-check' ? 'rebrand-check-two' : 'rebrand-check';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-rebrand-'));
  try {
    fs.cpSync(ROOT, tmp, { recursive: true, filter: (p) => !SKIP_DIRS.has(path.basename(p)) });
    const r = await node([path.join(tmp, 'scripts', 'rebrand.js'), '--name', name, '--owner', 'Example Owner', '--repo', 'example/' + name, '--copyright', 'Example Owner', '--overview', 'none']);
    if (!r.ok) return [result([r.out.slice(-300)], label)];
    // rebrand.js does not rewrite itself: its help text holds an example name.
    const left = walk(tmp, []).filter((f) => /\.(json|md|tpl|js|svg|ya?ml)$/.test(f) && path.basename(f) !== 'rebrand.js' && read(f).includes(old));
    const renamed = JSON.parse(read(path.join(tmp, 'plugin.json'))).name === name;
    const m = await node([path.join(tmp, 'skills', 'agent-scaffold', 'scripts', 'verify.js'), '--self', 'manifests']);
    return [result([...left.map((f) => '"' + old + '" is still in ' + path.relative(tmp, f)), !renamed && 'plugin.json kept its name: "name" in brand.json does not match it', !m.ok && 'the renamed manifests do not agree'], label)];
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}

// ---------------------------------------------------------------- main

async function main() {
  const args = process.argv.slice(2);
  if (args.some((a) => a !== '--list')) {
    process.stderr.write('usage: check.js [--list]\n');
    process.exit(1);
  }
  const files = walk(ROOT, []);
  const results = [...checkSkills(), ...checkLinks(files)];

  // An unknown part makes verify.js print the parts it has, so a new part is picked up here too.
  const parts = (/Parts: (.+)/.exec((await node([VERIFY, '--self', 'list-parts'])).out) || ['', ''])[1].split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) results.push(result(['could not read the list of parts from verify.js'], 'self-test'));

  const jobs = [
    ...parts.map((p) => () => checkPart(p)),
    checkRebrand,
    ...files.filter((f) => f.endsWith('.js')).map((f) => () => checkSyntax(f)),
  ];
  const worker = async () => {
    while (jobs.length) results.push(...await jobs.shift()());
  };
  await Promise.all(Array.from({ length: JOBS }, worker));

  const failed = results.filter((r) => r.problems.length);
  if (args.includes('--list')) for (const r of results) if (!r.problems.length) console.log('PASS  ' + r.label);
  for (const r of failed) for (const p of r.problems) console.log('FAIL  ' + r.label + ': ' + p);
  console.log((failed.length ? '\n' + failed.length + ' of ' + results.length + ' checks failed' : 'All ' + results.length + ' checks passed'));
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error('check.js error: ' + e.message);
  process.exit(1);
});
