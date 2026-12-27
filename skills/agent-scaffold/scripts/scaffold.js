#!/usr/bin/env node
/*
 * agent-scaffold scaffold.js
 * Deterministic helpers for the agent-scaffold skill. No dependencies.
 *
 *   node scaffold.js detect  <repo> [--tools <list>] [--force]
 *   node scaffold.js hooks   <repo> [--tools ...] [--force] [--dry-run]
 *   node scaffold.js adr     <repo> [--dry-run]   (docs/ and the decision log in it; an existing docs/ or ADR folder is kept)
 *   node scaffold.js agents  <repo> [--tools ...] [--force] [--dry-run]
 *   node scaffold.js mirror  <repo> [--tools ...] [--force] [--dry-run]   (.claude/rules and .claude/skills -> each tool's own folders)
 *   node scaffold.js fill    <template> <repo> [--vars KEY=value ...]
 *   node scaffold.js report  <repo>
 *   node scaffold.js validate <repo>   (check every SKILL.md under .github/skills and .agents/skills against the Agent Skills spec; exit 1 on a problem)
 *   node scaffold.js quality <repo>
 *   node scaffold.js init    <repo> [--tools ...] [--layers ...]   (fast path, no analysis)
 *   node scaffold.js starters <repo> [--layers frontend,backend]
 *
 * --tools: a comma list of claude, copilot, cursor, agy, codex; "both" = claude,copilot (default); "all" = all five.
 * mirror, fill and report default to the tools already set up in the repo.
 *
 * No-clobber rule: an existing target is never overwritten unless --force; the new
 * content is written beside it as <name>.generated.<ext>. The hook wiring files a tool reads from
 * one fixed path (settings.json, hooks.json) are the exception: they are merged, keeping the user's entries.
 * The decision log is project history: once it exists it is never replaced, not even with --force.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SKILL_DIR = path.resolve(__dirname, '..');
const ASSETS = path.join(SKILL_DIR, 'assets');
// What the scaffold writes for each AI tool. .claude/ (rules, skills, hook scripts) is the source for all of them.
//   wiring  the file that makes the tool run the guard; `asset` is its template, `merge` when users keep their own hooks in it
//   skills  the folder that gets a copy of each skill; .agents/skills serves Cursor, Antigravity and Codex at once
//   rules   the tool's own rule files, for tools that do not load .claude/rules or an @import in AGENTS.md
const TOOLS = {
  claude: { label: 'Claude Code', wiring: '.claude/settings.json', agent: '.claude/agents/git-reconciler.md' },
  copilot: { label: 'Copilot CLI', wiring: '.github/hooks/agent-guard.json', asset: 'copilot.hooks.json', agent: '.github/agents/git-reconciler.agent.md', skills: '.github/skills', rules: (n) => '.github/instructions/' + n + '.instructions.md' },
  cursor: { label: 'Cursor CLI', wiring: '.cursor/hooks.json', asset: 'cursor.hooks.json', merge: true, agent: '.cursor/agents/git-reconciler.md', skills: '.agents/skills', rules: (n) => '.cursor/rules/' + n + '.mdc' },
  agy: { label: 'Antigravity CLI', wiring: '.agents/hooks.json', asset: 'agy.hooks.json', merge: true, agent: '.agents/agents/git-reconciler.md', skills: '.agents/skills', rules: (n) => '.agents/rules/' + n + '.md' },
  codex: { label: 'Codex CLI', wiring: '.codex/hooks.json', asset: 'codex.hooks.json', merge: true, agent: '.codex/agents/git-reconciler.toml', skills: '.agents/skills' },
};
const TOOL_IDS = Object.keys(TOOLS);

const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', '.angular', '.cache', 'uploads', 'logs', 'backups', '.next', 'out', 'tmp', 'vendor', '__pycache__', '.venv', 'venv']);

const FE_DEPS = ['@angular/core', 'react', 'vue', 'svelte', 'next', 'nuxt', '@sveltejs/kit', 'solid-js', 'preact'];
const BE_DEPS = ['express', '@nestjs/core', 'fastify', 'koa', '@hapi/hapi', 'hono', 'mongoose', 'prisma', '@prisma/client', 'sequelize', 'typeorm', 'knex', 'pg', 'mysql2'];

// Quality gates are package scripts, listed in the order they should run; the first script name found wins.
const GATE_SCRIPTS = [
  { gate: 'lint', names: ['lint', 'lint:check', 'eslint'] },
  { gate: 'format', names: ['format:check', 'prettier:check', 'fmt:check', 'format', 'prettier', 'fmt'] },
  { gate: 'typecheck', names: ['typecheck', 'type-check', 'check-types', 'tsc', 'types'] },
  { gate: 'test', names: ['test', 'test:unit', 'test:ci'] },
  { gate: 'build', names: ['build'] },
];

// A quality tool counts when its dependency, its config file, or its package.json key is present.
const QUALITY_TOOLS = [
  { name: 'ESLint', deps: ['eslint'], key: 'eslintConfig', files: ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs', 'eslint.config.ts', '.eslintrc.json', '.eslintrc.js', '.eslintrc.cjs', '.eslintrc.yml', '.eslintrc.yaml', '.eslintrc'] },
  { name: 'Prettier', deps: ['prettier'], key: 'prettier', files: ['.prettierrc', '.prettierrc.json', '.prettierrc.js', '.prettierrc.cjs', '.prettierrc.yml', '.prettierrc.yaml', 'prettier.config.js', 'prettier.config.cjs', 'prettier.config.mjs'] },
  { name: 'Biome', deps: ['@biomejs/biome'], files: ['biome.json', 'biome.jsonc'] },
  { name: 'TypeScript', deps: ['typescript'], files: ['tsconfig.json'] },
  { name: 'Stylelint', deps: ['stylelint'], key: 'stylelint', files: ['.stylelintrc.json', '.stylelintrc', 'stylelint.config.js'] },
  { name: 'Jest', deps: ['jest'], key: 'jest', files: ['jest.config.js', 'jest.config.ts', 'jest.config.cjs', 'jest.config.mjs', 'jest.config.json'] },
  { name: 'Vitest', deps: ['vitest'], files: ['vitest.config.ts', 'vitest.config.js', 'vitest.config.mts'] },
  { name: 'Mocha', deps: ['mocha'], key: 'mocha', files: ['.mocharc.json', '.mocharc.js', '.mocharc.cjs', '.mocharc.yml'] },
  { name: 'Karma', deps: ['karma'], files: ['karma.conf.js'] },
  { name: 'Playwright', deps: ['@playwright/test'], files: ['playwright.config.ts', 'playwright.config.js'] },
  { name: 'Cypress', deps: ['cypress'], files: ['cypress.config.ts', 'cypress.config.js'] },
  { name: 'Husky', deps: ['husky'], files: ['.husky'] },
  { name: 'lint-staged', deps: ['lint-staged'], key: 'lint-staged', files: ['.lintstagedrc', '.lintstagedrc.json', 'lint-staged.config.js'] },
  { name: 'commitlint', deps: ['@commitlint/cli'], key: 'commitlint', files: ['commitlint.config.js', '.commitlintrc.json'] },
  { name: 'EditorConfig', deps: [], files: ['.editorconfig'] },
  { name: 'pre-commit', deps: [], files: ['.pre-commit-config.yaml'] },
  { name: 'Ruff', deps: [], files: ['ruff.toml', '.ruff.toml'] },
  { name: 'Flake8', deps: [], files: ['.flake8'] },
  { name: 'pytest', deps: [], files: ['pytest.ini', 'conftest.py'] },
  { name: 'golangci-lint', deps: [], files: ['.golangci.yml', '.golangci.yaml'] },
  { name: 'RuboCop', deps: [], files: ['.rubocop.yml'] },
  { name: 'PHPUnit', deps: [], files: ['phpunit.xml', 'phpunit.xml.dist'] },
];
const CI_CONFIGS = ['.gitlab-ci.yml', 'azure-pipelines.yml', 'Jenkinsfile', '.circleci/config.yml', 'bitbucket-pipelines.yml'];

// "both", "all" or a comma list, in TOOLS order. An unknown name is an error, so a typo never sets up the wrong tool.
function parseTools(value) {
  const names = String(value || 'both').toLowerCase().split(/[,\s]+/).filter(Boolean)
    .reduce((a, n) => a.concat(n === 'all' ? TOOL_IDS : n === 'both' ? ['claude', 'copilot'] : [n]), []);
  const bad = names.filter((n) => !TOOLS[n]);
  if (bad.length || !names.length) throw new Error('unknown tool "' + bad.join(', ') + '". Use a comma list of ' + TOOL_IDS.join(', ') + ', or both, or all.');
  return TOOL_IDS.filter((id) => names.includes(id));
}

// The tools whose guard wiring is already in the repo.
function installedTools(root) {
  return TOOL_IDS.filter((id) => {
    try {
      return fs.readFileSync(path.join(root, TOOLS[id].wiring), 'utf8').includes('.claude/hooks/guard.js');
    } catch (e) {
      return false;
    }
  });
}

// The tools the scaffold set up here: the guard is wired, or its sub-agent is there and the wiring has been lost.
function scaffoldedTools(root) {
  const wired = installedTools(root);
  return TOOL_IDS.filter((id) => wired.includes(id) || exists(path.join(root, TOOLS[id].agent)));
}

function parseArgs(argv) {
  const out = { _: [], tools: null, force: false, dryRun: false, vars: {}, from: '', layers: '', with: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') out.force = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--tools') out.tools = parseTools(argv[++i]);
    else if (a === '--layers') out.layers = argv[++i] || '';
    else if (a === '--vars') {
      while (argv[i + 1] && !argv[i + 1].startsWith('--')) {
        const parts = argv[++i].split('=');
        out.vars[parts[0]] = parts.slice(1).join('=');
      }
    } else out._.push(a);
  }
  return out;
}

function sh(cmd, cwd) {
  try {
    return execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim();
  } catch (e) {
    return '';
  }
}

function readJson(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return null;
  }
}

function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch (e) {
    return false;
  }
}

function rel(root, p) {
  return path.relative(root, p).replace(/\\/g, '/');
}

function generatedName(p) {
  const ext = path.extname(p);
  const base = ext ? p.slice(0, -ext.length) : p;
  return base + '.generated' + (ext || '.txt');
}

function walk(root, opts) {
  const maxDepth = opts.maxDepth || 6;
  const limit = opts.limit || 5000;
  const out = [];
  const stack = [{ dir: root, depth: 0 }];
  while (stack.length && out.length < limit) {
    const item = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(item.dir, { withFileTypes: true });
    } catch (e) {
      continue;
    }
    for (const e of entries) {
      const full = path.join(item.dir, e.name);
      if (e.isDirectory()) {
        if (IGNORE_DIRS.has(e.name) || (e.name.startsWith('.') && !opts.includeDot)) continue;
        if (item.depth < maxDepth) stack.push({ dir: full, depth: item.depth + 1 });
      } else if (e.isFile()) {
        out.push(full);
      }
    }
  }
  return out;
}

// The target is the folder the user is in, never the git top level above it: .claude/ and .github/ belong to that folder.
function resolveRoot(arg) {
  return path.resolve(arg || '.');
}

// Git top level when the target folder sits inside a bigger repository, else ''.
function outerRepo(root) {
  const top = sh('git rev-parse --show-toplevel', root);
  if (!top) return '';
  const same = path.resolve(top).toLowerCase() === path.resolve(root).toLowerCase();
  return same ? '' : path.resolve(top).split(path.sep).join('/');
}

function detectKind(deps) {
  const names = Object.keys(deps);
  const fe = FE_DEPS.filter((d) => names.includes(d));
  const be = BE_DEPS.filter((d) => names.includes(d));
  const kind = fe.length && be.length ? 'fullstack' : fe.length ? 'frontend' : be.length ? 'backend' : 'unknown';
  return { kind, feFrameworks: fe, beFrameworks: be };
}

function packageInfo(dir) {
  const pkg = readJson(path.join(dir, 'package.json'));
  if (!pkg) return null;
  const deps = Object.assign({}, pkg.dependencies || {}, pkg.devDependencies || {});
  return Object.assign({ dir, name: pkg.name || path.basename(dir), scripts: pkg.scripts || {}, deps, keys: Object.keys(pkg) }, detectKind(deps));
}

// Sub-folders of a directory, skipping ignored and dot folders.
function subDirs(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !IGNORE_DIRS.has(e.name) && !e.name.startsWith('.'))
      .map((e) => path.join(dir, e.name));
  } catch (e) {
    return [];
  }
}

// Root package, declared workspaces ("dir" or "dir/*"), the usual monorepo folders, and any top-level folder with its own package.json.
function findPackages(root) {
  const rootPkg = packageInfo(root);
  const raw = readJson(path.join(root, 'package.json')) || {};
  const declared = Array.isArray(raw.workspaces) ? raw.workspaces : (raw.workspaces && raw.workspaces.packages) || [];
  let dirs = [];
  for (const w of declared) {
    const clean = String(w).replace(/\\/g, '/').replace(/\/+$/, '');
    if (/\/\*\*?$/.test(clean)) dirs = dirs.concat(subDirs(path.join(root, clean.replace(/\/\*\*?$/, ''))));
    else if (!clean.includes('*')) dirs.push(path.join(root, clean));
  }
  for (const ws of ['packages', 'apps', 'services', 'libs']) dirs = dirs.concat(subDirs(path.join(root, ws)));
  dirs = dirs.concat(subDirs(root));
  const pkgs = rootPkg ? [rootPkg] : [];
  const seen = new Set([path.resolve(root)]);
  for (const d of dirs) {
    const key = path.resolve(d);
    if (seen.has(key)) continue;
    seen.add(key);
    const info = packageInfo(d);
    if (info) pkgs.push(info);
  }
  return pkgs;
}

function otherManifests(root) {
  const names = ['requirements.txt', 'pyproject.toml', 'go.mod', 'pom.xml', 'build.gradle', 'Cargo.toml', 'composer.json', 'Gemfile'];
  const csproj = walk(root, { maxDepth: 2, limit: 500 }).filter((f) => /\.csproj$/.test(f));
  return names.filter((n) => exists(path.join(root, n))).concat(csproj.map((f) => rel(root, f)));
}

function packageManager(root) {
  if (exists(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (exists(path.join(root, 'yarn.lock'))) return 'yarn';
  if (exists(path.join(root, 'bun.lockb')) || exists(path.join(root, 'bun.lock'))) return 'bun';
  if (exists(path.join(root, 'package-lock.json')) || exists(path.join(root, 'package.json'))) return 'npm';
  return '';
}

function gitFacts(root) {
  const remotesRaw = sh('git remote -v', root);
  const remotes = new Set();
  for (const line of remotesRaw.split('\n')) {
    const m = line.match(/github\.com[:/]([^/\s]+\/[^/\s]+?)(\.git)?(\s|$)/i);
    if (m) remotes.add(m[1]);
  }
  let defaultBranch = sh('git symbolic-ref --short refs/remotes/origin/HEAD', root).replace(/^origin\//, '');
  if (!defaultBranch) {
    const branches = sh('git branch --list main master', root);
    defaultBranch = /\bmain\b/.test(branches) ? 'main' : /\bmaster\b/.test(branches) ? 'master' : 'main';
  }
  return {
    isRepo: !!sh('git rev-parse --is-inside-work-tree', root),
    remotes: Array.from(remotes),
    currentBranch: sh('git branch --show-current', root),
    defaultBranch,
  };
}

function registryHost(root) {
  const candidates = [path.join(root, '.npmrc'), path.join(process.env.USERPROFILE || process.env.HOME || '', '.npmrc')];
  for (const p of candidates) {
    try {
      const m = fs.readFileSync(p, 'utf8').match(/^\s*registry\s*=\s*(\S+)/m);
      if (m) return new URL(m[1]).host;
    } catch (e) {
      // Not present or unreadable; fall through.
    }
  }
  return 'registry.npmjs.org';
}

function docCandidates(root) {
  const all = walk(root, { maxDepth: 3, limit: 4000 });
  const md = all.filter((f) => /\.(md|mdc|txt)$/i.test(f));
  const interesting = md.filter((f) => /readme|requirement|brd|prd|architecture|design|spec|domain|workflow|rule|guide|onboard|coding|style/i.test(path.basename(f)) || /[\\/]docs[\\/]/i.test(f));
  const fixed = ['AGENTS.md', 'CLAUDE.md', '.github/copilot-instructions.md', 'CLAUDE-AGENTS-template.md'].map((p) => path.join(root, p)).filter(exists);
  const ruleDirs = ['.claude/rules', '.cursor/rules', '.github/instructions'].map((d) => path.join(root, d)).filter(exists);
  const ruleFiles = [];
  for (const d of ruleDirs) ruleFiles.push.apply(ruleFiles, walk(d, { maxDepth: 3, limit: 100, includeDot: true }));
  return Array.from(new Set(fixed.concat(ruleFiles, interesting.slice(0, 40)))).map((f) => rel(root, f));
}

// Sample a few representative files per architectural layer so the skill can lift
// real snippets instead of inventing them. Files under a frontend package or folder are
// never offered as backend samples, and the other way round.
function sampleLayers(root, pkgs) {
  const SRC = '(js|ts|py|go|cs|java|php|rb|kt)';
  const files = walk(root, { maxDepth: 7, limit: 8000 }).filter((f) => /\.(js|ts|tsx|jsx|vue|svelte|html|scss|css|py|go|cs|java|php|rb|kt|prisma)$/i.test(f));
  const relFiles = files.map((f) => rel(root, f)).sort((a, b) => a.length - b.length);
  const prefix = (p) => rel(root, p.dir) + '/';
  const own = (pkgs || []).filter((p) => path.resolve(p.dir) !== path.resolve(root));
  const feDirs = own.filter((p) => p.kind === 'frontend').map(prefix);
  const beDirs = own.filter((p) => p.kind === 'backend').map(prefix);
  const FE_NAME = /^(frontend|front-end|client|web|ui|www)\//i;
  const BE_NAME = /^(backend|back-end|server|api)\//i;
  const isFe = (f) => feDirs.some((d) => f.startsWith(d)) || FE_NAME.test(f);
  const isBe = (f) => beDirs.some((d) => f.startsWith(d)) || BE_NAME.test(f);
  const feFiles = relFiles.filter((f) => !isBe(f));
  const beFiles = relFiles.filter((f) => !isFe(f));
  const pick = (list) => (re, n) => list.filter((f) => re.test(f)).slice(0, n || 3);
  const be = pick(beFiles);
  const fe = pick(feFiles);
  // Folder convention (controllers/x.ts) or file-name convention (x.controller.ts).
  const layer = (folders, suffixes) => new RegExp('(^|/)(' + folders + ')/.*\\.' + SRC + '$|\\.(' + suffixes + ')\\.' + SRC + '$', 'i');
  return {
    backend: {
      entry: be(new RegExp('^([^/]+/)?(src/)?(server|app|index|main|manage|program)\\.' + SRC + '$', 'i'), 2),
      models: be(new RegExp('(^|/)(models?|entities)/[^/]+\\.' + SRC + '$|\\.(model|entity)\\.' + SRC + '$|(^|/)schema\\.prisma$', 'i')),
      services: be(layer('services?', 'service')),
      controllers: be(layer('controllers?', 'controller')),
      routes: be(new RegExp('(^|/)(routes?|routers?)/.*\\.' + SRC + '$|\\.(routes?|router)\\.' + SRC + '$|(^|/)routes\\.' + SRC + '$', 'i')),
      middlewares: be(layer('middlewares?', 'middleware'), 2),
      dto: be(layer('dtos?|validators?|schemas?', 'dto|schema|validator'), 2),
      config: be(new RegExp('(^|/)config/[^/]+\\.' + SRC + '$', 'i'), 2),
      tests: be(new RegExp('\\.(test|spec)\\.' + SRC + '$|_test\\.' + SRC + '$|(^|/)test_[^/]+\\.py$', 'i'), 2),
    },
    frontend: {
      components: fe(/\.component\.(ts|html|scss)$|(^|\/)components?\/.*\.(tsx|jsx|vue|svelte)$/i, 4).filter((f) => !/\.(test|spec)\./i.test(f)),
      pages: fe(/(^|\/)(pages?|views?|screens?)\/.*\.(ts|tsx|jsx|vue|svelte|html)$/i, 3),
      services: fe(/\.service\.ts$|(^|\/)(api|services?|hooks?)\/[^/]+\.(ts|tsx|js)$|(^|\/)api\.(ts|js)$/i).filter((f) => !/(^|\/)types?\//i.test(f)),
      routes: fe(/app\.routes\.ts$|routing\.module\.ts$|(^|\/)routes?\.(ts|tsx|js)$|(^|\/)router\//i, 2),
      forms: fe(/form[^/]*\.component\.ts$|(^|\/)forms?\/|Form\.(tsx|jsx|vue|svelte)$/, 2),
      styles: fe(/(^|\/)src\/(styles|index)\.(scss|css)$|theme[^/]*\.(scss|css)$|tailwind\.config\.(js|ts)$|variables\.(scss|css)$/i, 3),
      i18n: fe(/(^|\/)(i18n|locales?)\/[^/]+\.json$/i, 2),
      env: fe(/environments?\/environment[^/]*\.ts$/i, 2),
      tests: fe(/\.spec\.ts$|\.test\.(ts|tsx|jsx)$/i, 2),
    },
  };
}

function envVarNames(root) {
  const names = new Set();
  for (const f of ['.env.example', '.env.sample', '.env.template']) {
    try {
      for (const line of fs.readFileSync(path.join(root, f), 'utf8').split('\n')) {
        const m = line.match(/^\s*([A-Z][A-Z0-9_]+)\s*=/);
        if (m) names.add(m[1]);
      }
    } catch (e) {
      // Optional file.
    }
  }
  const files = walk(root, { maxDepth: 6, limit: 6000 }).filter((f) => /\.(js|ts|mjs|cjs)$/i.test(f)).slice(0, 300);
  for (const f of files) {
    try {
      const src = fs.readFileSync(f, 'utf8');
      const re = /process\.env\.([A-Z][A-Z0-9_]+)|import\.meta\.env\.([A-Z][A-Z0-9_]+)/g;
      let m;
      while ((m = re.exec(src))) names.add(m[1] || m[2]);
    } catch (e) {
      // Skip unreadable files.
    }
  }
  return Array.from(names).sort();
}

// Facts for the code-quality skill: runnable gates per package, tools with their config, CI files.
function qualityFacts(root, pkgs, pm) {
  const gates = [];
  const rootGates = new Set();
  for (const p of pkgs) {
    const isRoot = path.resolve(p.dir) === path.resolve(root);
    for (const g of GATE_SCRIPTS) {
      if (!isRoot && rootGates.has(g.gate)) continue;
      // The npm-init stub ("no test specified") is not a real gate.
      const script = g.names.find((n) => p.scripts[n] && !/no test specified/i.test(p.scripts[n]));
      if (script && isRoot) rootGates.add(g.gate);
      if (script) gates.push({ dir: rel(root, p.dir) || '.', gate: g.gate, command: (pm || 'npm') + (script === 'test' ? ' test' : ' run ' + script), runs: p.scripts[script] });
    }
  }
  const dirs = [root].concat(pkgs.map((p) => p.dir).filter((d) => d !== root));
  const tools = [];
  for (const t of QUALITY_TOOLS) {
    let config = '';
    for (const d of dirs) {
      const hit = t.files.find((f) => exists(path.join(d, f)));
      if (hit) {
        config = rel(root, path.join(d, hit));
        break;
      }
    }
    const keyed = t.key ? pkgs.find((p) => p.keys.includes(t.key)) : null;
    if (!config && keyed) config = rel(root, path.join(keyed.dir, 'package.json')) + '#' + t.key;
    if (config || pkgs.some((p) => t.deps.some((n) => p.deps[n] !== undefined))) tools.push({ name: t.name, config });
  }
  const ci = CI_CONFIGS.filter((f) => exists(path.join(root, f)));
  try {
    for (const f of fs.readdirSync(path.join(root, '.github', 'workflows')).sort()) {
      if (/\.ya?ml$/i.test(f)) ci.push('.github/workflows/' + f);
    }
  } catch (e) {
    // No workflows directory.
  }
  return { gates, tools, ci: ci.slice(0, 8) };
}

// Light read for the plugin's own code-quality skill: the gates plus the tailored skill when the repo has one.
function quality(root) {
  const pkgs = findPackages(root);
  const pm = packageManager(root);
  const tailored = '.claude/skills/code-quality/SKILL.md';
  return Object.assign({
    root: root.replace(/\\/g, '/'),
    projectName: pkgs[0] ? pkgs[0].name : path.basename(root),
    packageManager: pm,
    otherManifests: otherManifests(root),
    tailoredSkill: exists(path.join(root, tailored)) ? tailored : '',
  }, qualityFacts(root, pkgs, pm));
}

// Which layers this folder holds, and why. Signals: dependencies, other manifests, source files, sub-folder names, the folder's own name.
function detectLayers(root, pkgs, others) {
  const files = walk(root, { maxDepth: 7, limit: 8000 }).map((f) => rel(root, f));
  const count = (re) => files.filter((p) => re.test(p)).length;
  let tops = [];
  try {
    tops = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name.toLowerCase());
  } catch (e) { /* Unreadable root: no folder hints. */ }
  const name = path.basename(root).toLowerCase();
  const SRC = '(js|ts|py|go|cs|java|php|rb|kt)';
  const feDeps = Array.from(new Set([].concat.apply([], pkgs.map((p) => p.feFrameworks))));
  const beDeps = Array.from(new Set([].concat.apply([], pkgs.map((p) => p.beFrameworks))));
  const feFiles = count(/\.(tsx|jsx|vue|svelte)$|\.component\.(ts|html)$/i);
  const staticSite = count(/(^|\/)index\.html$/i) > 0 && count(/\.(css|scss)$/i) > 0;
  const beStrict = count(new RegExp('(^|/)(controllers?|migrations?|repositories|handlers|middlewares?)/.*\\.' + SRC + '$', 'i'));
  const beLoose = count(new RegExp('(^|/)(routes?|routers?|models?|entities|services?|api)/.*\\.' + SRC + '$', 'i'));
  const beEntry = count(new RegExp('^(src/)?(server|manage|program|main)\\.' + SRC + '$', 'i'));
  const otherSrc = others.length ? count(/\.(py|go|cs|java|php|rb|kt|rs)$/i) : 0;
  const feDir = tops.filter((t) => /^(frontend|front-end|client|web|ui|www)$/.test(t));
  const beDir = tops.filter((t) => /^(backend|back-end|server|api)$/.test(t));
  const feName = /(^|[-_. ])(client|frontend|front-end|front|web|ui)$/.test(name);
  const beName = /(^|[-_. ])(api|server|backend|back-end|back|service)$/.test(name);

  const fe = [];
  if (feDeps.length) fe.push('dependency: ' + feDeps.join(', '));
  if (feFiles) fe.push(feFiles + ' component files');
  else if (staticSite && !beDeps.length && !others.length) fe.push('index.html with stylesheets');
  if (feDir.length) fe.push('folder: ' + feDir.join(', '));
  if (feName) fe.push('folder name: ' + name);

  const be = [];
  if (beDeps.length) be.push('dependency: ' + beDeps.join(', '));
  if (others.length) be.push('manifest: ' + others.join(', '));
  if (beStrict) be.push(beStrict + ' files in controllers, migrations, handlers or middleware');
  if (beDir.length) be.push('folder: ' + beDir.join(', '));
  if (beName) be.push('folder name: ' + name);

  // Routes, models and services exist in frontends too, so they only count as backend code next to a backend signal.
  const beBacked = beDeps.length > 0 || others.length > 0 || beDir.length > 0 || beName;
  return {
    anyCode: count(/[.](js|ts|tsx|jsx|vue|svelte|html|py|go|cs|java|php|rb|kt|rs)$/i) > 0,
    frontend: { present: fe.length > 0, hasCode: feFiles > 0 || (fe.length > 0 && staticSite), signals: fe },
    backend: { present: be.length > 0, hasCode: beStrict > 0 || otherSrc > 0 || (beBacked && beLoose + beEntry > 0), signals: be },
  };
}

// Starter skill folder per layer, under assets/starters/.
const STARTERS = { frontend: 'frontend-design', backend: 'backend-design' };

// Per layer: 'mirror' when the folder has code to copy patterns from, 'starter' when the layer is planned but empty, null when absent.
// A folder with no signal at all gets both starters and `ask`, so the user picks.
function skillModes(layers) {
  const none = !layers.frontend.present && !layers.backend.present;
  const mode = (l) => (none ? 'starter' : !l.present ? null : l.hasCode ? 'mirror' : 'starter');
  return {
    frontend: mode(layers.frontend),
    backend: mode(layers.backend),
    ask: none,
    newProject: !layers.anyCode,
  };
}

// Skills the scaffold writes into .claude/skills for this folder, by layer mode. Only these are mirrored to the other tools:
// a skill another tool installed (for example playwright-cli) stays where that tool put it, so its updates are not shadowed.
function scaffoldSkills(modes) {
  const names = [];
  for (const layer of ['frontend', 'backend']) {
    if (modes[layer] === 'mirror') names.push(layer + '-skills');
    if (modes[layer] === 'starter' && STARTERS[layer]) names.push(STARTERS[layer]);
  }
  names.push('code-quality');
  return names;
}
const ALL_SCAFFOLD_SKILLS = ['code-quality', 'frontend-skills', 'backend-skills'].concat(Object.keys(STARTERS).map((k) => STARTERS[k]));

// Marker the mirror step puts in every copy, so a re-run refreshes its own copies and never a hand-written file.
const MIRROR_MARK = '<!-- Generated from .claude/';
function isOwnMirror(abs) {
  try {
    return fs.readFileSync(abs, 'utf8').includes(MIRROR_MARK);
  } catch (e) {
    return false;
  }
}

// The distinct skill copy folders of the chosen tools, each with the tools it serves.
function skillDirs(tools) {
  const dirs = new Map();
  for (const id of tools) if (TOOLS[id].skills) dirs.set(TOOLS[id].skills, (dirs.get(TOOLS[id].skills) || []).concat(id));
  return dirs;
}

// The decision log, as a path in the repo. A docs/ that already has an ADR folder keeps it, under its own name.
function adrLog(root) {
  const entries = (dir) => {
    try {
      return fs.readdirSync(path.join(root, dir), { withFileTypes: true });
    } catch (e) {
      return [];
    }
  };
  let dir = 'docs/adr';
  for (const base of ['docs', 'docs/architecture']) {
    const hit = entries(base).find((e) => e.isDirectory() && /^(adrs?|decisions|architect(ure|ural)-decisions)$/i.test(e.name));
    if (hit) {
      dir = base + '/' + hit.name;
      break;
    }
  }
  const log = entries(dir).find((e) => e.isFile() && /^decisions\.md$/i.test(e.name));
  return dir + '/' + (log ? log.name : 'decisions.md');
}

// Create the decision log, and docs/ with it when the project has none. Nothing that exists is changed.
function adr(root, args) {
  const target = adrLog(root);
  if (exists(path.join(root, target))) return [{ target, action: 'unchanged', wroteTo: target }];
  const results = [];
  writeTarget(root, target, fill('decisions.md.tpl', root, args), args, results);
  return results;
}

function targetSpecs(root, tools, modes, force) {
  const wantClaude = tools.includes('claude');
  const wantCopilot = tools.includes('copilot');
  const specs = [];
  const add = (p, owner, when, mirrorOf) => {
    if (when === false) return;
    const abs = path.join(root, p);
    const ex = exists(abs);
    // A copy made by `mirror` is rewritten by `mirror`, never by hand.
    if (mirrorOf) {
      specs.push({ path: p, owner, exists: ex, mirrorOf, writeTo: ex && !force && !isOwnMirror(abs) ? rel(root, generatedName(abs)) : p });
      return;
    }
    // A file that still carries scaffold comments is an unfinished draft from a fast run: complete it in place.
    const draft = ex && /\.md$/i.test(p) && fs.readFileSync(abs, 'utf8').includes('<!-- agent-scaffold:');
    const spec = { path: p, owner, exists: ex, writeTo: ex && !force && !draft ? rel(root, generatedName(abs)) : p };
    if (draft) spec.draft = true;
    specs.push(spec);
  };
  add('AGENTS.md', 'shared');
  add('CLAUDE.md', 'claude', wantClaude);
  add('.github/copilot-instructions.md', 'copilot', wantCopilot);
  add('.claude/rules/tech-stack.md', 'shared');
  add('.claude/rules/design-notes.md', 'shared');
  add('.claude/rules/requirements.md', 'shared');
  for (const id of tools) {
    if (TOOLS[id].rules) for (const r of ['tech-stack', 'design-notes', 'requirements']) add(TOOLS[id].rules(r), id, true, '.claude/rules/' + r + '.md');
  }
  add('.claude/hooks/guard.js', 'shared');
  add('.claude/hooks/prompt-guard.js', 'shared');
  add('.claude/hooks/activity-logger.js', 'shared');
  add('.claude/hooks/package.json', 'shared');
  for (const id of tools) {
    add(TOOLS[id].wiring, id);
    // Merged in place, never written beside the original.
    if (id === 'claude' || TOOLS[id].merge) specs[specs.length - 1].writeTo = TOOLS[id].wiring;
  }
  for (const name of scaffoldSkills(modes)) {
    add('.claude/skills/' + name + '/SKILL.md', 'shared');
    for (const [dir, ids] of skillDirs(tools)) add(dir + '/' + name + '/SKILL.md', ids.join(', '), true, '.claude/skills/' + name + '/SKILL.md');
  }
  for (const id of tools) add(TOOLS[id].agent, id);
  const log = adrLog(root);
  add(log, 'shared');
  // Written by `adr` when missing; afterwards bullets are only added to it.
  Object.assign(specs[specs.length - 1], { writeTo: log, appendOnly: true });
  return specs;
}

function detect(root, args) {
  const pkgs = findPackages(root);
  const primary = pkgs[0] || null;
  const others = otherManifests(root);
  const found = detectLayers(root, pkgs, others);
  const kind = found.frontend.present && found.backend.present ? 'fullstack' : found.frontend.present ? 'frontend' : found.backend.present ? 'backend' : 'unknown';
  const git = gitFacts(root);
  const today = new Date().toISOString().slice(0, 10);
  const pm = packageManager(root);
  const testCmd = primary && primary.scripts.test ? (pm || 'npm') + ' test' : '';
  const layers = sampleLayers(root, pkgs);
  // A layer the folder does not have offers no samples, so frontend files are never mistaken for backend ones.
  for (const side of ['frontend', 'backend']) {
    if (found[side].present || (!found.frontend.present && !found.backend.present)) continue;
    for (const k of Object.keys(layers[side])) layers[side][k] = [];
  }
  const modes = skillModes(found);
  return {
    root: root.replace(/\\/g, '/'),
    projectName: primary ? primary.name : path.basename(root),
    kind,
    tools: args.tools,
    outerRepo: outerRepo(root),
    skillModes: modes,
    layerSignals: { frontend: found.frontend.signals, backend: found.backend.signals },
    packageManager: pm,
    packages: pkgs.map((p) => ({ dir: rel(root, p.dir) || '.', name: p.name, kind: p.kind, feFrameworks: p.feFrameworks, beFrameworks: p.beFrameworks, scripts: p.scripts, deps: p.deps })),
    otherManifests: others,
    git,
    repoAllowlist: git.remotes.length ? git.remotes.join(', ') : '<REPO_ALLOWLIST>',
    registryHost: registryHost(root),
    testCommand: testCmd,
    quality: qualityFacts(root, pkgs, pm),
    date: today,
    envVarNames: envVarNames(root),
    docs: docCandidates(root),
    layers,
    targets: targetSpecs(root, args.tools, modes, args.force),
  };
}

function writeTarget(root, relPath, content, args, results) {
  const abs = path.join(root, relPath);
  const ex = exists(abs);
  let action = 'written';
  let dest = abs;
  if (ex) {
    const current = fs.readFileSync(abs, 'utf8');
    if (current === content) action = 'unchanged';
    else if (!args.force) {
      dest = generatedName(abs);
      action = 'generated';
    } else action = 'overwritten';
  }
  if (!args.dryRun && action !== 'unchanged') {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  }
  results.push({ target: relPath, action: args.dryRun && action !== 'unchanged' ? 'dry-run:' + action : action, wroteTo: rel(root, dest) });
}

function unionArray(a, b) {
  const seen = new Set((a || []).map((x) => JSON.stringify(x)));
  const out = (a || []).slice();
  for (const x of b || []) {
    const k = JSON.stringify(x);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(x);
    }
  }
  return out;
}

// Permission rules earlier versions of the scaffold wrote. They blocked setup work (creating .env from a template,
// reading .env.example, rm -rf node_modules, git add -A, database shells) that guard.js now judges case by case.
const RETIRED_RULES = {
  deny: ['Read(./.env.*)', 'Read(**/.env.*)', 'Edit(./.env.*)', 'Edit(**/.env.*)', 'Write(./.env)', 'Write(./.env.*)', 'Write(**/.env)', 'Write(**/.env.*)', 'Read(**/.npmrc)', 'Read(**/credentials*)', 'Bash(rm -rf:*)', 'Bash(rm -fr:*)', 'Bash(rm -r:*)', 'Bash(rm -R:*)', 'PowerShell(Remove-Item * -Recurse*)'],
  ask: ['Bash(rm:*)', 'Bash(rmdir:*)', 'Bash(del:*)', 'Bash(unlink:*)', 'Bash(git branch -D:*)', 'Bash(git branch -d:*)', 'Bash(git clean:*)', 'Bash(git checkout -- *)', 'Bash(git restore:*)', 'Bash(git rm:*)', 'Bash(git add -A:*)', 'Bash(git stash drop:*)', 'Bash(git stash clear:*)', 'Bash(mongosh:*)', 'Bash(mongo:*)', 'Bash(psql:*)', 'Bash(mysql:*)', 'Bash(sqlite3:*)', 'PowerShell(Remove-Item:*)', 'PowerShell(rm:*)', 'PowerShell(del:*)', 'PowerShell(rd:*)'],
};

const OWN_HOOK = /\.claude\/hooks\/(guard|prompt-guard|activity-logger)\.js/;

// Add the scaffold's entries of each event to a hooks object. Its own older entries are replaced, not duplicated.
function mergeEvents(current, fresh) {
  const out = Object.assign({}, current);
  for (const event of Object.keys(out)) {
    if (!Array.isArray(out[event])) continue;
    out[event] = out[event].filter((h) => !OWN_HOOK.test(JSON.stringify(h)));
    if (!out[event].length && !fresh[event]) delete out[event];
  }
  for (const event of Object.keys(fresh)) out[event] = unionArray(out[event], fresh[event]);
  return out;
}

// .cursor/hooks.json, .codex/hooks.json and .agents/hooks.json: one fixed file per tool, so the user's hooks live there too.
// Cursor and Codex keep events under "hooks"; Antigravity has named groups at the top level, one of them ours.
function mergeWiring(root, id, args, results) {
  const relPath = TOOLS[id].wiring;
  const abs = path.join(root, relPath);
  const text = fs.readFileSync(path.join(ASSETS, 'hooks', TOOLS[id].asset), 'utf8');
  const fresh = JSON.parse(text);
  const current = exists(abs) ? readJson(abs) : null;
  const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  if (!exists(abs)) return writeTarget(root, relPath, text, args, results);
  if (!isObject(current) || (fresh.hooks && current.hooks !== undefined && !isObject(current.hooks))) {
    writeTarget(root, relPath, text, Object.assign({}, args, { force: false }), results);
    results[results.length - 1].note = 'existing ' + relPath + ' is not a valid hooks file; the guard wiring was written beside it and is NOT active until merged';
    return undefined;
  }
  const merged = fresh.hooks
    ? Object.assign({}, fresh, current, { hooks: mergeEvents(current.hooks || {}, fresh.hooks) })
    : Object.assign({}, current, fresh);
  const same = JSON.stringify(merged) === JSON.stringify(current);
  if (!same && !args.dryRun) fs.writeFileSync(abs, JSON.stringify(merged, null, 2) + '\n');
  results.push({ target: relPath, action: same ? 'unchanged' : (args.dryRun ? 'dry-run:' : '') + 'merged', wroteTo: relPath });
  return undefined;
}

function mergeSettings(root, args, results) {
  const fragment = readJson(path.join(ASSETS, 'hooks', 'claude.settings.fragment.json'));
  const relPath = '.claude/settings.json';
  const abs = path.join(root, relPath);
  let current = {};
  const had = exists(abs);
  if (had) {
    current = readJson(abs);
    if (!current) {
      writeTarget(root, relPath, JSON.stringify(fragment, null, 2) + '\n', Object.assign({}, args, { force: false }), results);
      results[results.length - 1].note = 'existing settings.json is not valid JSON; fragment written beside it';
      return;
    }
  }
  const merged = JSON.parse(JSON.stringify(current));
  merged.permissions = merged.permissions || {};
  for (const key of ['deny', 'ask']) {
    // Rules an older scaffold added and the guard now decides itself are taken out; the user's own rules stay.
    const kept = (merged.permissions[key] || []).filter((r) => !RETIRED_RULES[key].includes(r));
    merged.permissions[key] = unionArray(kept, fragment.permissions[key]);
  }
  merged.hooks = mergeEvents(merged.hooks || {}, fragment.hooks);
  const content = JSON.stringify(merged, null, 2) + '\n';
  const before = had ? fs.readFileSync(abs, 'utf8') : '';
  if (before === content) {
    results.push({ target: relPath, action: 'unchanged', wroteTo: relPath });
    return;
  }
  if (!args.dryRun) {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  results.push({ target: relPath, action: (args.dryRun ? 'dry-run:' : '') + (had ? 'merged' : 'written'), wroteTo: relPath });
}

function hooks(root, args) {
  const results = [];
  // package.json keeps the scripts CommonJS in a project with "type": "module"; without it node refuses to run them.
  for (const f of ['guard.js', 'prompt-guard.js', 'activity-logger.js', 'package.json']) {
    writeTarget(root, '.claude/hooks/' + f, fs.readFileSync(path.join(ASSETS, 'hooks', f), 'utf8'), args, results);
  }
  for (const id of args.tools) {
    if (id === 'claude') mergeSettings(root, args, results);
    else if (TOOLS[id].merge) mergeWiring(root, id, args, results);
    else writeTarget(root, TOOLS[id].wiring, fs.readFileSync(path.join(ASSETS, 'hooks', TOOLS[id].asset), 'utf8'), args, results);
  }
  const logDir = path.join(root, 'docs', 'activity-log');
  if (!exists(logDir)) {
    if (!args.dryRun) fs.mkdirSync(logDir, { recursive: true });
    results.push({ target: 'docs/activity-log/', action: (args.dryRun ? 'dry-run:' : '') + 'created', wroteTo: 'docs/activity-log/' });
  }
  return results;
}

function fillVars(text, vars) {
  return text.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
}

// Placeholder values for the templates. The shared files name every tool set up here, not only the ones of this run,
// so adding a tool later does not drop the earlier ones from AGENTS.md.
function mechanicalVars(detected, overrides) {
  const wired = installedTools(detected.root);
  const d = Object.assign({}, detected, { tools: TOOL_IDS.filter((id) => detected.tools.includes(id) || wired.includes(id)) });
  const skillsList = [];
  const m = d.skillModes;
  if (m.frontend === 'mirror') skillsList.push('- `frontend-skills` - how to add components, pages, services, forms in this repo.');
  if (m.backend === 'mirror') skillsList.push('- `backend-skills` - how to add models, services, controllers, routes in this repo.');
  for (const layer of ['frontend', 'backend']) {
    if (m[layer] === 'starter' && STARTERS[layer]) skillsList.push('- `' + STARTERS[layer] + '` - starter ' + layer + ' guidance for a new codebase; re-run the scaffold once there is code to get a skill mirrored from it.');
  }
  skillsList.push('- `code-quality` - quality gates (lint, format, typecheck, test, build), review checklist and refactor rules for this repo.');
  const copies = Array.from(skillDirs(d.tools)).map(([dir, ids]) => '`' + dir + '/` (' + ids.map((id) => TOOLS[id].label).join(', ') + ')');
  skillsList.push('', 'Source: `.claude/skills/<name>/SKILL.md`.' + (copies.length ? ' Copies made by the mirror step: ' + copies.join(', ') + '. Edit the source, then re-run it.' : ''));
  const pm = d.packageManager || 'npm';
  const scripts = d.packages[0] ? Object.entries(d.packages[0].scripts).map((kv) => pm + ' run ' + kv[0] + '    # ' + kv[1]).join('\n') : '';
  // Gates grouped by package; the directory heading only appears when more than one package has gates.
  const q = d.quality;
  const manyDirs = new Set(q.gates.map((g) => g.dir)).size > 1;
  const gateLines = [];
  q.gates.forEach((g, i) => {
    if (manyDirs && (i === 0 || q.gates[i - 1].dir !== g.dir)) gateLines.push('# in ' + (g.dir === '.' ? 'the repo root' : g.dir));
    gateLines.push(g.command + '    # ' + g.gate + ': ' + g.runs);
  });
  return Object.assign({
    PROJECT_NAME: d.projectName,
    PROJECT_KIND: d.kind,
    REPO_ALLOWLIST: d.repoAllowlist,
    REGISTRY_HOST: d.registryHost,
    DATE: d.date,
    ADR_LOG: adrLog(d.root),
    DEFAULT_BRANCH: d.git.defaultBranch || 'main',
    TEST_CMD: d.testCommand || '(no test script found)',
    PACKAGE_MANAGER: pm,
    SCRIPTS: scripts,
    ENV_VARS: d.envVarNames.length ? d.envVarNames.map((n) => '- `' + n + '`').join('\n') : '- (none detected)',
    QUALITY_GATES: gateLines.length ? gateLines.join('\n') : '# none detected - add the lint, format, typecheck, test and build commands this repo uses',
    QUALITY_TOOLS: q.tools.length ? q.tools.map((t) => '- ' + t.name + ': ' + (t.config ? '`' + t.config + '`' : 'dependency only, no config file found')).join('\n') : '- (none detected)',
    CI_FILES: q.ci.length ? q.ci.map((f) => '- `' + f + '`').join('\n') : '- (none detected)',
    RULES_IMPORTS: ['@.claude/rules/tech-stack.md', '@.claude/rules/requirements.md'].join('\n'),
    SKILLS_LIST: skillsList.join('\n') || '- (none generated)',
    AGENTS_LIST: '- `git-reconciler` - merge conflicts, diverged branches, PR mergeability via git + gh. ' + d.tools.map((id) => TOOLS[id].label + ': `' + TOOLS[id].agent + '`').join('; ') + '.',
    HOOKS_SUMMARY: [
      '- Deny (secrets): reading, printing or overwriting an existing `.env*` (templates such as `.env.example` are fine), keys, `secrets/`, credentials, an `.npmrc` with a token; dumping env vars or printing secret ones (`printenv`, `env`, `echo $API_KEY`, `gh auth token`); writing a real key, token or credentialed connection string into a file or command; staging a secret file (`git add .env`, or `git add -A` while one is not ignored).',
      '- Deny (destructive): `git push --force` / `-f` / `+ref` / `--delete`, `reset --hard`, `clean -f`, `checkout .` / `restore .`, `branch -D`, `stash drop|clear`, history rewrite, `--no-verify`; recursive deletes of anything but build output; deleting important files (`package.json`, configs, README, LICENSE, `.git`, migrations, databases, `.env`); disk wipes, database drops and unfiltered deletes, `terraform destroy`.',
      '- Ask: single-file deletes, discarding one file (`git checkout -- f`, `git restore f`), `git rm`, credential-like literals in code, mass database writes, dev database resets (`prisma migrate reset`).',
      '- Allowed: package installs (npm, pnpm, yarn, bun, pip), project generators, `git init/add/commit/push`, creating and editing files without secrets (including the agent config folders such as `.claude/`), a new `.env` from `.env.example` or with sample values, deleting build output (`node_modules`, `dist`, `.next`, lockfiles).',
      '- Scripts: `.claude/hooks/guard.js` (decision), `.claude/hooks/prompt-guard.js` (reminder), `.claude/hooks/activity-logger.js` (writes `docs/activity-log/`).',
      '- Wiring: ' + d.tools.map((id) => TOOLS[id].label + ' `' + TOOLS[id].wiring + '`').join('; ') + '. Start the tool from this folder so the paths resolve.',
    ].concat(
      d.tools.includes('codex') || d.tools.includes('cursor') ? ['- Where the tool cannot show a prompt from a hook (Codex; Cursor file edits), "Ask" is blocked instead: tell the user what is needed and let them run it.'] : []
    ).join('\n'),
  }, overrides || {});
}

function agents(root, args) {
  const d = detect(root, args);
  const vars = mechanicalVars(d, args.vars);
  const results = [];
  for (const id of args.tools) writeTarget(root, TOOLS[id].agent, reconciler(id, vars), args, results);
  return results;
}

// The git-reconciler sub-agent in each tool's format. The instructions are the same for every tool, so Cursor,
// Antigravity and Codex reuse the Claude template's body under their own header.
function reconciler(id, vars) {
  const template = (f) => fillVars(fs.readFileSync(path.join(ASSETS, 'templates', f), 'utf8'), vars);
  if (id === 'copilot') return template('git-reconciler.copilot.agent.md');
  const text = template('git-reconciler.claude.md');
  if (id === 'claude') return text;
  const sk = splitSkill(text);
  const line = (k) => sk.blocks.find((b) => b.key === k).lines.join('\n');
  const body = sk.body.trim();
  if (id === 'codex') {
    // TOML: a literal string keeps backslashes and quotes as they are; JSON escapes are valid in a basic string.
    const literal = body.includes("'''") ? JSON.stringify(body) : "'''\n" + body + "\n'''";
    return 'name = "git-reconciler"\ndescription = ' + JSON.stringify(fmValue({ lines: [line('description')] })) + '\ndeveloper_instructions = ' + literal + '\n';
  }
  const extra = id === 'cursor' ? ['model: inherit'] : ['subagent: true'];
  return '---\n' + [line('name'), line('description')].concat(extra).join('\n') + '\n---\n\n' + body + '\n';
}

// Mirror .claude/rules/*.md and the scaffold's skills in .claude/skills/ into the folders and formats the other tools read.
function mirror(root, args) {
  const d = detect(root, args);
  return mirrorRules(root, args, d).concat(mirrorSkills(root, args));
}

const RULE_ABOUT = {
  'tech-stack': 'Tech stack, commands and environment of this repo.',
  'design-notes': 'Code templates, design system and layer map. Read before UI or layer work.',
  requirements: 'Business requirements and rules of this project.',
};

// The frontmatter that scopes a rule file in each tool. A rule applies always, or only to the files in `exts`.
function ruleHeader(id, name, exts) {
  const about = RULE_ABOUT[name] || 'Project rule: ' + name.replace(/[^A-Za-z0-9 _.-]/g, '') + '.';
  const list = (exts || []).map((x) => '**/*.' + x);
  if (id === 'copilot') return 'applyTo: "' + (exts ? '**/*.{' + exts.join(',') + '}' : '**') + '"';
  if (id === 'cursor') return 'description: ' + about + '\n' + (exts ? 'globs: ' + list.join(', ') + '\nalwaysApply: false' : 'alwaysApply: true');
  return (exts ? 'trigger: glob\nglobs: "' + list.join(', ') + '"' : 'trigger: always_on') + '\ndescription: "' + about + '"';
}

function mirrorRules(root, args, d) {
  const rulesDir = path.join(root, '.claude', 'rules');
  const results = [];
  const ids = args.tools.filter((id) => TOOLS[id].rules);
  if (!ids.length) return results;
  if (!exists(rulesDir)) return [{ target: '.claude/rules', action: 'missing', wroteTo: '' }];
  const extsFor = (name) => {
    if (!/design-notes/i.test(name)) return null;
    return d.kind === 'backend' ? ['js', 'ts', 'html', 'css'] : ['ts', 'tsx', 'jsx', 'js', 'vue', 'svelte', 'html', 'scss', 'css'];
  };
  for (const f of fs.readdirSync(rulesDir)) {
    if (!/\.md$/i.test(f) || /\.generated\.md$/i.test(f)) continue;
    const body = fs.readFileSync(path.join(rulesDir, f), 'utf8').replace(/^---[\s\S]*?---\s*/, '');
    const name = f.replace(/\.md$/i, '');
    for (const id of ids) {
      const content = '---\n' + ruleHeader(id, name, extsFor(name)) + '\n---\n' + MIRROR_MARK + 'rules/' + f + ' by agent-scaffold. Edit the source, then re-run: scaffold.js mirror -->\n\n' + body;
      const target = TOOLS[id].rules(name);
      const own = isOwnMirror(path.join(root, target));
      writeTarget(root, target, content, own ? Object.assign({}, args, { force: true }) : args, results);
    }
  }
  return results;
}

// Frontmatter keys Copilot understands (Agent Skills spec at agentskills.io, plus the VS Code / Copilot CLI extras).
// A Claude-only key (model, effort, hooks, paths, ...) is dropped from the Copilot copy.
const COPILOT_SKILL_KEYS = ['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools', 'argument-hint', 'user-invocable', 'disable-model-invocation', 'context'];

// Split SKILL.md into its frontmatter key blocks (a key line plus its indented continuation lines) and the body.
function splitSkill(text) {
  const t = text.replace(/\r\n/g, '\n');
  const m = t.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { blocks: [], body: t, hasFrontmatter: false };
  const blocks = [];
  for (const line of m[1].split('\n')) {
    const k = line.match(/^([A-Za-z0-9_-]+):/);
    if (k || !blocks.length) blocks.push({ key: k ? k[1] : '', lines: [line] });
    else blocks[blocks.length - 1].lines.push(line);
  }
  return { blocks, body: t.slice(m[0].length), hasFrontmatter: true };
}

// The value of a single-line or folded/quoted frontmatter key, as plain text.
function fmValue(block) {
  const first = block.lines[0].replace(/^[^:]*:\s*/, '');
  const rest = block.lines.slice(1).map((l) => l.trim()).filter(Boolean);
  const v = (/^[>|][-+]?$/.test(first) ? rest : [first].concat(rest)).join(' ').trim();
  return v.replace(/^(['"])([\s\S]*)\1$/, '$2');
}

// Check a SKILL.md against the Agent Skills spec as Copilot applies it. Returns a list of problems (empty = valid).
function validateSkill(text, dirName) {
  const problems = [];
  const sk = splitSkill(text);
  if (!sk.hasFrontmatter) return ['no YAML frontmatter on line 1'];
  const get = (k) => sk.blocks.find((b) => b.key === k);
  const name = get('name') ? fmValue(get('name')) : '';
  const desc = get('description') ? fmValue(get('description')) : '';
  if (!name) problems.push('name is missing');
  else {
    if (name.length > 64) problems.push('name is longer than 64 characters');
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) problems.push('name "' + name + '" must be lowercase letters, digits and single hyphens, not starting or ending with a hyphen');
    if (dirName && name !== dirName) problems.push('name "' + name + '" does not match its folder "' + dirName + '"');
  }
  if (!desc) problems.push('description is missing');
  else if (desc.length > 1024) problems.push('description is ' + desc.length + ' characters (max 1024)');
  const compat = get('compatibility');
  if (compat && fmValue(compat).length > 500) problems.push('compatibility is longer than 500 characters');
  const unknown = sk.blocks.map((b) => b.key).filter((k) => k && !COPILOT_SKILL_KEYS.includes(k));
  if (unknown.length) problems.push('frontmatter keys Copilot does not read: ' + unknown.join(', '));
  return problems;
}

// Claude Code paths in a skill body and the Copilot file that holds the same content.
function copilotPaths(body, root) {
  return body
    .replace(/\.claude\/rules\/([A-Za-z0-9_.-]+?)\.md\b/g, (m, n) => (exists(path.join(root, '.claude', 'rules', n + '.md')) ? '.github/instructions/' + n + '.instructions.md' : m))
    .replace(/\.claude\/skills\/([a-z0-9-]+)\//g, (m, n) => (ALL_SCAFFOLD_SKILLS.includes(n) ? '.github/skills/' + n + '/' : m))
    .replace(/\.claude\/agents\/([A-Za-z0-9_-]+)\.md\b/g, (m, n) => (exists(path.join(root, '.github', 'agents', n + '.agent.md')) ? '.github/agents/' + n + '.agent.md' : m));
}

// The Copilot form of a SKILL.md: LF line endings, frontmatter on line 1 holding only keys Copilot reads,
// the provenance marker as the first body line, and repo paths pointing at the .github/ copies.
// A copy in .agents/skills keeps the .claude/ paths: Cursor, Antigravity and Codex share it, and .claude/ is always there.
function copilotSkill(text, name, root, destDir) {
  const sk = splitSkill(text);
  const mark = MIRROR_MARK + 'skills/' + name + '/SKILL.md by agent-scaffold. Edit the source, then re-run: scaffold.js mirror -->\n';
  const body = destDir === '.agents/skills' ? sk.body : copilotPaths(sk.body, root);
  if (!sk.hasFrontmatter) return mark + body;
  const kept = sk.blocks.filter((b) => !b.key || COPILOT_SKILL_KEYS.includes(b.key));
  return '---\n' + kept.map((b) => b.lines.join('\n')).join('\n') + '\n---\n' + mark + body;
}

// Every file of each scaffold skill, sub-folders included, into <skills folder>/<name>/. SKILL.md is converted to the
// Copilot form (copilotSkill); other files are copied as they are. Each result carries `problems` when the copy breaks the spec.
function mirrorSkills(root, args) {
  const skillsDir = path.join(root, '.claude', 'skills');
  const results = [];
  const dirs = Array.from(skillDirs(args.tools).keys());
  if (!dirs.length) return results;
  if (!exists(skillsDir)) return [{ target: '.claude/skills', action: 'missing', wroteTo: '' }];
  for (const [name, base] of ALL_SCAFFOLD_SKILLS.reduce((a, n) => a.concat(dirs.map((b) => [n, b])), [])) {
    const src = path.join(skillsDir, name);
    if (!exists(path.join(src, 'SKILL.md'))) continue;
    const destDir = base + '/' + name;
    const destSkill = path.join(root, destDir, 'SKILL.md');
    // Ours when it is missing or carries the marker; a hand-written skill of the same name is never overwritten.
    const own = !exists(destSkill) || isOwnMirror(destSkill);
    const files = walk(src, { maxDepth: 4, limit: 200, includeDot: true })
      .map((f) => rel(src, f))
      .filter((f) => !/\.generated\.[a-z]+$/i.test(f))
      .sort();
    for (const f of files) {
      let content = fs.readFileSync(path.join(src, f), 'utf8');
      if (f === 'SKILL.md') content = copilotSkill(content, name, root, base);
      writeTarget(root, destDir + '/' + f, content, own ? Object.assign({}, args, { force: true }) : args, results);
      if (f === 'SKILL.md') {
        const problems = validateSkill(content, name);
        if (problems.length) results[results.length - 1].problems = problems;
      }
    }
  }
  return results;
}

function fill(templateName, root, args) {
  const d = detect(root, args);
  const vars = mechanicalVars(d, args.vars);
  const p = path.join(ASSETS, 'templates', templateName);
  if (!exists(p)) throw new Error('template not found: ' + templateName + '. Available: ' + fs.readdirSync(path.join(ASSETS, 'templates')).join(', '));
  return fillVars(fs.readFileSync(p, 'utf8'), vars);
}

// Fast path: everything the script can do without analysis, in one call. Content files are written as filled drafts.
function init(root, args) {
  const d = detect(root, args);
  const results = hooks(root, args).concat(adr(root, args), agents(root, args), starters(root, args));
  const drafts = [
    ['tech-stack.md.tpl', '.claude/rules/tech-stack.md', true],
    ['design-notes.md.tpl', '.claude/rules/design-notes.md', true],
    ['requirements.md.tpl', '.claude/rules/requirements.md', true],
    ['code-quality.SKILL.md.tpl', '.claude/skills/code-quality/SKILL.md', true],
    ['frontend-skills.SKILL.md.tpl', '.claude/skills/frontend-skills/SKILL.md', d.skillModes.frontend === 'mirror'],
    ['backend-skills.SKILL.md.tpl', '.claude/skills/backend-skills/SKILL.md', d.skillModes.backend === 'mirror'],
    ['AGENTS.md.tpl', 'AGENTS.md', true],
    ['CLAUDE.md.tpl', 'CLAUDE.md', args.tools.includes('claude')],
    ['copilot-instructions.md.tpl', '.github/copilot-instructions.md', args.tools.includes('copilot')],
  ];
  for (const row of drafts) {
    if (row[2]) writeTarget(root, row[1], fill(row[0], root, args), args, results);
  }
  return args.dryRun ? results : results.concat(mirror(root, args));
}

// Copy the bundled starter skill (every file, licence included) for each layer that has no code yet.
function starters(root, args) {
  const d = detect(root, args);
  const only = args.layers ? String(args.layers).split(',') : ['frontend', 'backend'];
  const results = [];
  for (const layer of only) {
    const name = STARTERS[layer];
    if (d.skillModes[layer] !== 'starter' || !name) continue;
    const src = path.join(ASSETS, 'starters', name);
    for (const f of fs.readdirSync(src).sort()) {
      writeTarget(root, '.claude/skills/' + name + '/' + f, fs.readFileSync(path.join(src, f), 'utf8'), args, results);
    }
  }
  return results;
}

function report(root, args) {
  const d = detect(root, Object.assign({}, args, { force: true }));
  const lines = ['# agent-scaffold report for ' + d.projectName + ' (' + d.kind + ')', ''];
  for (const t of d.targets) {
    const gen = path.join(root, generatedName(t.path));
    const mark = t.exists ? 'x' : ' ';
    const extra = exists(gen) ? '  <- merge pending: ' + rel(root, gen) : '';
    lines.push('- [' + mark + '] ' + t.path + ' (' + t.owner + ')' + extra);
  }
  const wired = installedTools(root);
  lines.push('');
  for (const id of TOOL_IDS) if (d.tools.includes(id) || wired.includes(id)) lines.push('- ' + TOOLS[id].label + ' guard wired: ' + (wired.includes(id) ? 'yes' : 'no'));
  lines.push('- Activity log dir: ' + (exists(path.join(root, 'docs', 'activity-log')) ? 'present' : 'missing'));
  lines.push('- Git remotes: ' + (d.git.remotes.length ? d.git.remotes.join(', ') : 'none (REPO_ALLOWLIST placeholder left for you to fill)'));
  return lines.join('\n');
}

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    const cmd = args._[0];
    if (!args.tools) {
      const found = /^(mirror|fill|report)$/.test(cmd) ? scaffoldedTools(resolveRoot(args._[cmd === 'fill' ? 2 : 1])) : [];
      args.tools = found.length ? found : parseTools('both');
    }
    if (cmd === 'detect') {
      process.stdout.write(JSON.stringify(detect(resolveRoot(args._[1]), args), null, 2) + '\n');
    } else if (cmd === 'hooks') {
      process.stdout.write(JSON.stringify(hooks(resolveRoot(args._[1]), args), null, 2) + '\n');
    } else if (cmd === 'adr') {
      process.stdout.write(JSON.stringify(adr(resolveRoot(args._[1]), args), null, 2) + '\n');
    } else if (cmd === 'agents') {
      process.stdout.write(JSON.stringify(agents(resolveRoot(args._[1]), args), null, 2) + '\n');
    } else if (cmd === 'mirror') {
      process.stdout.write(JSON.stringify(mirror(resolveRoot(args._[1]), args), null, 2) + '\n');
    } else if (cmd === 'fill') {
      process.stdout.write(fill(args._[1], resolveRoot(args._[2]), args));
    } else if (cmd === 'report') {
      process.stdout.write(report(resolveRoot(args._[1]), args) + '\n');
    } else if (cmd === 'init') {
      process.stdout.write(JSON.stringify(init(resolveRoot(args._[1]), args), null, 2) + '\n');
    } else if (cmd === 'starters') {
      process.stdout.write(JSON.stringify(starters(resolveRoot(args._[1]), args), null, 2) + '\n');
    } else if (cmd === 'validate') {
      // Every skill the other tools read (.github/skills, .agents/skills). .claude/skills may hold Claude-only keys, so it is not checked.
      const root = resolveRoot(args._[1]);
      const out = [];
      for (const dir of ['.github/skills', '.agents/skills']) {
        const base = path.join(root, dir);
        if (!exists(base)) continue;
        for (const n of fs.readdirSync(base).sort()) {
          const f = path.join(base, n, 'SKILL.md');
          if (exists(f)) out.push({ skill: dir + '/' + n + '/SKILL.md', problems: validateSkill(fs.readFileSync(f, 'utf8'), n) });
        }
      }
      process.stdout.write(JSON.stringify(out, null, 2) + '\n');
      if (out.some((x) => x.problems.length)) process.exit(1);
    } else if (cmd === 'quality') {
      process.stdout.write(JSON.stringify(quality(resolveRoot(args._[1])), null, 2) + '\n');
    } else {
      process.stderr.write('usage: scaffold.js <detect|init|hooks|adr|agents|mirror|validate|fill|report|quality|starters> ... (see file header)\n');
      process.exit(1);
    }
  } catch (e) {
    process.stderr.write('scaffold.js error: ' + e.message + '\n');
    process.exit(1);
  }
}

if (require.main === module) main();
module.exports = { TOOLS, adrLog, installedTools, scaffoldedTools, validateSkill, copilotSkill, splitSkill };
