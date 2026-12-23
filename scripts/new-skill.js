#!/usr/bin/env node
/*
 * new-skill.js - start a new skill in this plugin. No dependencies.
 *
 *   node scripts/new-skill.js <name> "<what it does>"
 *
 * Writes skills/<name>/SKILL.md and README.md and adds a row to the skills table in the main README.
 * Then replace every TODO and run: node scripts/check.js (it fails while a TODO is left).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const [name, what] = process.argv.slice(2).map((a) => a.trim());

function fail(msg) {
  console.error('new-skill: ' + msg);
  process.exit(1);
}

if (!name || !what) fail('usage: node scripts/new-skill.js <name> "<what it does>"');
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64) fail('the name must be lowercase letters, digits and single hyphens, at most 64 characters');
if (/[\r\n|]/.test(what)) fail('the description must be one line without "|"');
const dir = path.join(ROOT, 'skills', name);
if (fs.existsSync(dir)) fail('skills/' + name + ' already exists');

const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugin.json'), 'utf8')).name;
const readmeFile = path.join(ROOT, 'README.md');
const lines = fs.readFileSync(readmeFile, 'utf8').split('\n');
const last = lines.reduce((at, l, i) => (/^\| \[[^\]]+\]\(skills\/[^/]+\/README\.md\)/.test(l) ? i : at), -1);
if (last < 0) fail('the skills table was not found in README.md');

const sentence = what.replace(/\.$/, '');
const eol = lines[last].endsWith('\r') ? '\r' : '';
lines.splice(last + 1, 0, '| [' + name + '](skills/' + name + '/README.md) | ' + sentence + ' | `/' + plugin + ':' + name + '` | "TODO: how a user would ask" |' + eol);

fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'SKILL.md'), `---
name: ${name}
description: ${JSON.stringify(sentence + '. Use when the user TODO: the words they would use.')}
---

# ${name}

${sentence}.

## Step 1 - TODO

TODO: what to do. Put a script in \`scripts/\` for work that must be the same every time.

## Report

TODO: what to tell the user at the end.

## Rules

- Do not commit or push.
`);
fs.writeFileSync(path.join(dir, 'README.md'), `# ${name}

**In one sentence:** ${sentence}.

## How to start it

| You want to | Type | Or ask |
| --- | --- | --- |
| TODO | \`/${plugin}:${name}\` | "TODO" |
`);
fs.writeFileSync(readmeFile, lines.join('\n'));

console.log('Wrote skills/' + name + '/SKILL.md, skills/' + name + '/README.md and a row in README.md.');
console.log('Next: replace every TODO, then run node scripts/check.js');
