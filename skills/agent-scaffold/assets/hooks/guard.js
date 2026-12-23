#!/usr/bin/env node
/*
 * agent-scaffold guard.js
 * Permission guard that runs before every tool call in Claude Code, GitHub Copilot CLI, Cursor CLI,
 * Antigravity CLI (agy) and OpenAI Codex CLI. One policy, one script; a flag picks the answer format.
 *
 * Policy: block what destroys work or leaks secrets, flag what is risky, let normal work and repo setup run.
 *   deny  - reading, printing or overwriting secrets: existing .env* files, keys, credentials, secret env vars,
 *           auth tokens; writing a real secret or a credentialed connection string into a file or command;
 *           staging a secret file; force push and destructive git (reset --hard, clean -f, discard all changes,
 *           branch -D, stash drop/clear, remote branch delete, history rewrite, --no-verify);
 *           recursive deletes of anything but build output; deleting important project files;
 *           disk, database and cloud wipes
 *   ask   - single-file deletes, discarding one file's changes, git rm, hardcoded credential-like literals,
 *           mass database writes, dev database resets
 *   allow - everything else: package installs (npm, pnpm, yarn, bun, pip, ...), project generators, git init,
 *           add, commit, push, branch; creating and editing files without secrets, including the agent's own
 *           hooks and settings; .env.example and other templates; a new .env from a template or with sample
 *           values; deleting build output (node_modules, dist, .next, lockfiles, ...)
 *
 * Input:  hook payload JSON on stdin
 *         Claude (no flag): { tool_name, tool_input, cwd }
 *         --copilot:        { toolName, toolArgs, cwd }   (toolArgs may be a JSON string)
 *         --cursor:         beforeShellExecution { command, cwd }, beforeMCPExecution { tool_name, tool_input, mcp_server_name },
 *                           preToolUse { tool_name, tool_input, cwd }
 *         --agy:            { toolCall: { name, args }, cwd }
 *         --codex:          the Claude shape; file edits arrive as an apply_patch patch in tool_input.command
 * Output: decision JSON in the calling tool shape. No output means allow (--agy prints an explicit allow).
 * Codex, and Cursor for anything but shell and MCP calls, cannot show a prompt from a hook, so "ask" becomes "deny"
 * there, with a reason that sends the agent back to the user.
 * Failure policy: any internal error allows the call so a bug here can never break a session.
 * Copilot and Cursor deny also exit 2 (their documented exit code for deny).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const HOST = ['copilot', 'cursor', 'agy', 'codex'].find((h) => process.argv.includes('--' + h)) || '';

// ---------------------------------------------------------------- secret files

const SECRET_PATH = new RegExp([
  '(^|[\\\\/])\\.env(\\.[^\\\\/]+)?$',
  '\\.(pem|key|p12|pfx|jks|keystore|ppk)$',
  '(^|[\\\\/])id_(rsa|dsa|ecdsa|ed25519)$',
  '(^|[\\\\/])\\.(npmrc|netrc|pgpass|git-credentials)$',
  '(^|[\\\\/])\\.(ssh|aws|gnupg)[\\\\/]',
  '(^|[\\\\/])\\.kube[\\\\/]config$',
  '(^|[\\\\/])\\.docker[\\\\/]config\\.json$',
  '(^|[\\\\/])secrets?[\\\\/]',
  '(^|[\\\\/])credentials?(\\.(json|ya?ml|xml|txt|csv|ini|env|cfg|conf))?$',
  '(^|[\\\\/])service[-_]?account[^\\\\/]*\\.json$',
].join('|'), 'i');
// Templates hold the shape, not the values: .env.example, credentials.sample.json, ...
const SECRET_TEMPLATE = /[._-](example|sample|template|dist|defaults?)(\.[^\\/.]+)?$|(^|[\\/])(example|sample)\.env$/i;
const NPMRC = /(^|[\\/])\.npmrc$/i;
const NPM_AUTH = /(_auth|_authToken|_password)\s*=\s*(?!\s*\$\{)\S/i;
const IGNORE_FILE = /(^|[\\/])\.(git|docker|npm|eslint|prettier|vercel|gcloud|slug|cf)ignore$/i;

function isSecretPath(p) {
  const s = String(p || '').replace(/^['"]|['"]$/g, '');
  return !!s && SECRET_PATH.test(s) && !SECRET_TEMPLATE.test(s);
}

function fileExists(cwd, p) {
  try {
    return fs.existsSync(path.resolve(cwd, String(p).replace(/^['"]|['"]$/g, '')));
  } catch (e) {
    return true;
  }
}

function fileText(cwd, p) {
  try {
    const abs = path.resolve(cwd, p);
    if (fs.statSync(abs).size > 262144) return '';
    return fs.readFileSync(abs, 'utf8');
  } catch (e) {
    return '';
  }
}

// ---------------------------------------------------------------- secret content

const PLACEHOLDER = /x{4,}|\*{3,}|\.\.\.|example|sample|placeholder|your[_-]?|my[_-]?(secret|password|key|token)|changeme|change[_-]?me|replace|dummy|fake|redacted|todo|<[^>]*>|\$\{|^\$[A-Za-z_]|%[A-Za-z_]+%|process\.env|os\.environ|getenv|0{6,}|123456|abcdef|^(test|dev|local|secret|password|pass|pwd|admin|root|postgres|mysql|mongo|user|guest)$/i;
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?|host\.docker\.internal|[a-z0-9_-]+)(:\d+)?$/i;
const CONN = /\b([a-z][a-z0-9+.-]*):\/\/([^\s'"`@\/:]*):([^\s'"`@\/]+)@([^\s'"`\/?#,;)]+)/gi;
const SECRET_FORMATS = [
  [/\bAKIA[0-9A-Z]{16}\b/g, 'AWS access key id'],
  [/\bASIA[0-9A-Z]{16}\b/g, 'AWS temporary access key id'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, 'private key block'],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}/g, 'Anthropic API key'],
  [/\bsk-(proj-|svcacct-)?[A-Za-z0-9_-]{32,}/g, 'API key (sk- prefix)'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, 'GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}/g, 'GitHub token'],
  [/\bglpat-[A-Za-z0-9_-]{20,}/g, 'GitLab token'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/g, 'Slack token'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/g, 'Google API key'],
  [/\b[rs]k_live_[0-9a-zA-Z]{20,}/g, 'Stripe live key'],
  [/\bnpm_[A-Za-z0-9]{36}\b/g, 'npm token'],
  [/\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g, 'SendGrid key'],
];
const QUOTED_CRED = /\b[A-Za-z0-9_]*(api[_-]?key|secret|passw(or)?d|token|client[_-]?secret|private[_-]?key|access[_-]?key)[A-Za-z0-9_]*\b['"]?\s*[:=]\s*(['"`])([^'"`\s]{8,})\3/gi;
const ENV_CRED = /^[ \t]*(export[ \t]+)?[A-Z0-9_]*(API_?KEY|SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*[ \t]*=[ \t]*([^\s#'"]{12,})/gm;
const JWT = /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;

function realLooking(v) {
  return !PLACEHOLDER.test(v) && /[0-9]/.test(v) && /[A-Za-z]/.test(v);
}

// Real secrets in text: deny for known secret formats and credentialed connection strings to real hosts,
// ask for credential-like literals. Sample values (placeholders, example keys, local dev databases) pass.
function findSecret(text) {
  const t = String(text || '');
  if (!t) return null;
  let m;
  CONN.lastIndex = 0;
  while ((m = CONN.exec(t))) {
    const pass = m[3];
    const host = m[4];
    if (!PLACEHOLDER.test(pass) && !LOCAL_HOST.test(host)) return ['deny', 'connection string with embedded credentials for ' + host];
  }
  for (const [re, label] of SECRET_FORMATS) {
    re.lastIndex = 0;
    while ((m = re.exec(t))) {
      const around = label === 'private key block' ? t.slice(m.index, m.index + 160) : m[0];
      if (label === 'private key block' ? !/\.\.\.|<|example|placeholder/i.test(around.slice(m[0].length)) : !PLACEHOLDER.test(around)) return ['deny', label];
    }
  }
  for (const re of [QUOTED_CRED, ENV_CRED]) {
    re.lastIndex = 0;
    while ((m = re.exec(t))) {
      const v = m[m.length - 1];
      if (realLooking(v)) return ['ask', 'hardcoded credential-like value'];
    }
  }
  JWT.lastIndex = 0;
  if (JWT.test(t)) return ['ask', 'JSON web token'];
  return null;
}

// ---------------------------------------------------------------- shell parsing

function splitSegments(cmd) {
  return String(cmd).split(/\|\||&&|[;|\n]/).map((s) => s.trim()).filter(Boolean);
}

function tokenize(seg) {
  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(seg))) out.push(m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]);
  return out;
}

// Redirect targets of a segment, and the segment without them.
function redirects(seg) {
  const dests = [];
  const rest = seg.replace(/(\d?>>?|>\|)\s*("[^"]+"|'[^']+'|[^\s;&|<>]+)/g, (all, op, target) => {
    if (/^&\d$/.test(target)) return ' ';
    dests.push({ path: target.replace(/^['"]|['"]$/g, ''), append: op.endsWith('>>') });
    return ' ';
  });
  return { dests, rest };
}

// Drop wrappers (sudo, env VAR=1, npx, pnpm dlx, ...) so the real command comes first.
function stripPrefix(toks) {
  let i = 0;
  for (;;) {
    const t = (toks[i] || '').toLowerCase();
    if (/^(sudo|doas|command|builtin|nohup|time|exec|shx|call|&)$/.test(t)) i++;
    else if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(toks[i] || '')) i++;
    else if (t === 'env' && /=/.test(toks[i + 1] || '')) i++;
    else if (/^(npx|bunx|pnpx)$/.test(t)) {
      i++;
      while (/^-/.test(toks[i] || '')) i++;
    } else if (/^(pnpm|yarn|npm)$/.test(t) && /^(dlx|exec|x)$/.test((toks[i + 1] || '').toLowerCase())) {
      i += 2;
      while (/^-/.test(toks[i] || '')) i++;
    } else break;
  }
  return toks.slice(i);
}

function cmdName(tok) {
  return path.basename(String(tok || '')).toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/, '');
}

// ---------------------------------------------------------------- deletes

// Build output and caches: safe to delete, the next install or build recreates them.
const REGEN = new Set(['node_modules', 'dist', 'build', 'out', '.next', '.nuxt', '.output', '.svelte-kit', '.turbo', '.cache', '.parcel-cache', '.vite', '.angular', '.expo', '.gradle', '.dart_tool', 'coverage', '.nyc_output', 'target', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', '.venv', 'venv', 'tmp', '.tmp', 'temp', 'storybook-static', '.eslintcache', '.vercel', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock', 'npm-debug.log', 'yarn-error.log']);
const REGEN_FILE = /\.(log|tmp|bak|orig|rej|swp|tsbuildinfo|pyc)$/i;
// Project files whose loss breaks the repo or loses data. Deleting one is blocked.
const IMPORTANT_BASE = /^(package\.json|\.gitignore|\.gitattributes|readme(\..+)?|licen[cs]e(\..+)?|copying|dockerfile|docker-compose.*\.ya?ml|compose\.ya?ml|tsconfig.*\.json|jsconfig\.json|pyproject\.toml|setup\.py|requirements.*\.txt|pipfile|go\.mod|go\.sum|cargo\.toml|pom\.xml|build\.gradle(\.kts)?|settings\.gradle(\.kts)?|gemfile|composer\.json|makefile|agents\.md|claude\.md|schema\.prisma|.*\.sqlite3?|.*\.db)$/i;
const ROOTISH = new Set(['*', '.', '..', '/', '~', '/*', './*', '../*', '~/*', '.*']);
const PS_VALUE_PARAMS = /^-(erroraction|ea|filter|include|exclude|credential|stream|warningaction|wa|informationaction|ia)$/i;

function classifyTarget(t, cwd) {
  const raw = String(t).replace(/^['"]|['"]$/g, '');
  if (/^[~$%]|\$/.test(raw) && !ROOTISH.has(raw)) return 'unknown';
  let norm = raw.replace(/\\/g, '/');
  if (norm.length > 1) norm = norm.replace(/\/+$/, '');
  if (ROOTISH.has(norm) || /^[a-z]:\/?\*?$/i.test(norm)) return 'root';
  if (/^\/|^[a-z]:\//i.test(norm)) {
    const relp = path.relative(cwd, raw);
    if (!relp) return 'root';
    if (relp.startsWith('..') || path.isAbsolute(relp)) return 'outside';
    norm = relp.replace(/\\/g, '/');
  }
  const segs = norm.split('/').filter((s) => s && s !== '.');
  if (segs.includes('..')) return 'outside';
  if (!segs.length) return 'root';
  const base = segs[segs.length - 1];
  if (segs.includes('.git') || segs.includes('migrations') || IMPORTANT_BASE.test(base) || isSecretPath(norm)) return 'important';
  if (REGEN.has(base.toLowerCase()) || REGEN_FILE.test(base)) return 'regen';
  if (/[*?]/.test(base)) return 'glob';
  return 'plain';
}

function analyzeDelete(toks, cwd) {
  const name = cmdName(toks[0]);
  const DELETE = /^(rm|del|erase|rmdir|rd|remove-item|ri|unlink|rimraf|del-cli|trash)$/;
  if (!DELETE.test(name)) return null;
  let recursive = name === 'rimraf' || name === 'del-cli';
  const targets = [];
  for (let i = 1; i < toks.length; i++) {
    const t = toks[i];
    if (t === '--') continue;
    if (/^--recursive$/i.test(t) || /^-recurse$/i.test(t) || (/^-[a-zA-Z]{1,4}$/.test(t) && /r/i.test(t) && name !== 'remove-item' && name !== 'ri') || (/^-r$/i.test(t))) {
      recursive = true;
      continue;
    }
    if (/^\/[a-z]$/i.test(t) && /^(del|erase|rmdir|rd)$/.test(name)) {
      if (/^\/s$/i.test(t)) recursive = true;
      continue;
    }
    if (/^-(path|literalpath)$/i.test(t)) continue;
    if (PS_VALUE_PARAMS.test(t)) {
      i++;
      continue;
    }
    if (/^-/.test(t)) continue;
    targets.push(t);
  }
  if (!targets.length) return null;
  const kinds = targets.map((t) => [t, classifyTarget(t, cwd)]);
  const hit = (k) => kinds.find((x) => x[1] === k);
  const label = 'Blocked delete (' + toks.slice(0, 6).join(' ') + ')';
  if (hit('root')) return ['deny', label + ': "' + hit('root')[0] + '" is the project root or everything in a folder.'];
  if (hit('important')) return ['deny', label + ': "' + hit('important')[0] + '" is an important project file (manifest, config, docs, database, secrets or git data). Ask the user to delete it themselves.'];
  if (recursive) {
    const bad = kinds.find((x) => x[1] !== 'regen');
    if (!bad) return null;
    return ['deny', label + ': recursive delete of "' + bad[0] + '". Only build output and caches (node_modules, dist, build, .next, coverage, lockfiles, ...) may be removed recursively.'];
  }
  if (kinds.every((x) => x[1] === 'regen')) return null;
  return ['ask', 'Delete ' + targets.slice(0, 5).join(', ') + '? Confirm the file is no longer needed.'];
}

// ---------------------------------------------------------------- git

function analyzeGit(toks, cwd) {
  if (cmdName(toks[0]) !== 'git') return null;
  let i = 1;
  let dir = cwd;
  while (i < toks.length && /^-/.test(toks[i])) {
    if (toks[i] === '-C') {
      dir = path.resolve(cwd, toks[i + 1] || '.');
      i += 2;
    } else if (toks[i] === '-c') i += 2;
    else i++;
  }
  const sub = (toks[i] || '').toLowerCase();
  const args = toks.slice(i + 1);
  const has = (re) => args.some((a) => re.test(a));
  const shortHas = (ch) => args.some((a) => /^-[a-zA-Z]+$/.test(a) && a.includes(ch));
  const afterDashes = args.indexOf('--') >= 0 ? args.slice(args.indexOf('--') + 1) : [];
  const broad = (list) => list.some((a) => /^(\.|\.\/|:\/|\*|:\/\*|\.\/\*)$/.test(a));
  const line = toks.join(' ').slice(0, 200);

  if (has(/^--no-verify$/) || (sub === 'commit' && shortHas('n'))) return ['deny', 'Blocked (git --no-verify skips the repo hooks): ' + line];
  switch (sub) {
    case 'push':
      if (has(/^--force/) || shortHas('f') || has(/^--mirror$/) || has(/^\+/)) return ['deny', 'Blocked (git force push rewrites the remote and can erase teammates\' work): ' + line];
      if (has(/^--delete$/) || shortHas('d') || has(/^--prune$/) || args.some((a) => /^:[^/]/.test(a))) return ['deny', 'Blocked (deleting a remote branch or tag): ' + line];
      return null;
    case 'reset':
      return has(/^--hard$/) ? ['deny', 'Blocked (git reset --hard discards uncommitted work): ' + line] : null;
    case 'clean':
      if (has(/^(-n|--dry-run)$/) || shortHas('n')) return null;
      return has(/^--force$/) || shortHas('f') ? ['deny', 'Blocked (git clean -f permanently deletes untracked files): ' + line] : null;
    case 'checkout':
      if (has(/^(-f|--force)$/)) return ['deny', 'Blocked (git checkout --force discards local changes): ' + line];
      if (broad(afterDashes) || broad(args)) return ['deny', 'Blocked (discarding all uncommitted changes): ' + line];
      if (afterDashes.length) return ['ask', 'Discard uncommitted changes in ' + afterDashes.join(' ') + '? This cannot be undone.'];
      return null;
    case 'restore': {
      const staged = has(/^(--staged|-S)$/);
      const worktree = has(/^(--worktree|-W)$/);
      if (staged && !worktree) return null;
      const paths = args.filter((a) => !/^-/.test(a));
      if (broad(paths)) return ['deny', 'Blocked (discarding all uncommitted changes): ' + line];
      return paths.length ? ['ask', 'Discard uncommitted changes in ' + paths.join(' ') + '? This cannot be undone.'] : null;
    }
    case 'switch':
      return has(/^(-f|--force|--discard-changes)$/) ? ['deny', 'Blocked (git switch --discard-changes discards local changes): ' + line] : null;
    case 'branch':
      if (args.includes('-D') || ((has(/^(-d|--delete)$/)) && has(/^(-f|--force)$/))) return ['deny', 'Blocked (git branch -D deletes unmerged work): ' + line + '. Use git branch -d, which refuses unmerged branches.'];
      return null;
    case 'stash':
      return /^(drop|clear)$/.test((args[0] || '').toLowerCase()) ? ['deny', 'Blocked (git stash ' + args[0] + ' deletes stashed work): ' + line] : null;
    case 'rm':
      if (has(/^--cached$/)) return null;
      if (has(/^--force$/) || shortHas('f')) return ['deny', 'Blocked (git rm -f deletes files with uncommitted changes): ' + line];
      return ['ask', 'git rm deletes the files from disk too (use --cached to only untrack). Confirm: ' + line];
    case 'filter-branch':
    case 'filter-repo':
      return ['deny', 'Blocked (git history rewrite): ' + line];
    case 'update-ref':
      return has(/^-d$/) ? ['deny', 'Blocked (git update-ref -d deletes a ref): ' + line] : null;
    case 'reflog':
      return /^(expire|delete)$/.test((args[0] || '').toLowerCase()) ? ['deny', 'Blocked (git reflog ' + args[0] + ' removes the recovery log): ' + line] : null;
    case 'gc':
      return has(/^--prune=(now|all)$/) ? ['deny', 'Blocked (git gc --prune=now removes unreachable commits for good): ' + line] : null;
    case 'tag':
      return has(/^(-d|--delete)$/) ? ['ask', 'Delete tag(s)? ' + line] : null;
    case 'add': {
      const named = args.filter((a) => !/^-/.test(a));
      const secret = named.find(isSecretPath);
      if (secret) return ['deny', 'Blocked: staging secret file "' + secret + '" would commit it. Add it to .gitignore instead.'];
      if (has(/^(-A|--all)$/) || named.some((a) => /^(\.|\*|:\/|-u)$/.test(a)) || has(/^(-u|--update)$/)) {
        const found = unignoredSecrets(dir);
        if (found && found.length) return ['deny', 'Blocked: this would stage secret file(s) ' + found.join(', ') + '. Add them to .gitignore first, then stage again.'];
      }
      return null;
    }
    default:
      return null;
  }
}

// Untracked or modified files git would stage that look like secrets. null when git cannot answer.
function unignoredSecrets(dir) {
  try {
    const r = spawnSync('git', ['ls-files', '-o', '-m', '--exclude-standard', '-z'], { cwd: dir, encoding: 'utf8', timeout: 3000, maxBuffer: 32 * 1024 * 1024 });
    if (r.status !== 0 || typeof r.stdout !== 'string') return null;
    // An .npmrc without an auth token is plain config and belongs in the repo.
    return r.stdout.split('\0').filter(Boolean).filter((f) => isSecretPath(f) && !(NPMRC.test(f) && !NPM_AUTH.test(fileText(dir, f)))).slice(0, 5);
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------- env and token leaks

const SECRET_VAR = /(SECRET|TOKEN|PASSW(OR)?D|^PASS$|_PASS$|_PWD$|API_?KEY|PRIVATE|CREDENTIAL|AUTH(?!OR)|DATABASE_URL|DB_URL|MONGO(DB)?_URI|REDIS_URL|_DSN$|^DSN$|CONN(ECTION)?_?STR|ACCESS_KEY|SESSION_KEY|SIGNING|WEBHOOK)/i;
const WHOLE_DENY = [
  [/\bdd\s+if=/i, 'dd'],
  [/\bmkfs(\.\w+)?\b/i, 'mkfs'],
  [/(^|[\s;&|(])shred\s/i, 'shred'],
  [/(^|[\s;&|(])format(\.com)?\s+[a-z]:/i, 'format drive'],
  [/\b(diskpart|format-volume|clear-disk|remove-partition|initialize-disk)\b/i, 'disk wipe'],
  [/>\s*\/dev\/(sd|nvme|hd|disk)/i, 'raw disk write'],
  [/:\(\)\s*\{\s*:\|:&\s*\};:/, 'fork bomb'],
  [/\bchmod\s+(-R|--recursive)\s+\S*\s+\/(\s|$)/i, 'recursive chmod of /'],
  [/\bchown\s+(-R|--recursive)\s+\S+\s+\/(\s|$)/i, 'recursive chown of /'],
  [/\bdrop\s+(database|table|collection|schema)\b/i, 'database drop'],
  [/\btruncate\s+table\b/i, 'TRUNCATE TABLE'],
  [/\bdelete\s+from\s+[\w."`\[\]]+\s*(;|"|'|$)/i, 'DELETE without WHERE'],
  [/\.(dropDatabase|drop)\s*\(\s*\)/i, 'database drop'],
  [/\.(deleteMany|remove)\s*\(\s*(\{\s*\})?\s*\)/i, 'unfiltered mass delete'],
  [/\bflush(all|db)\b/i, 'redis flush'],
  [/\b(db:drop|migrate:fresh)\b/i, 'database drop'],
  [/\baws\s+s3\s+rb\b/i, 'aws s3 rb (bucket delete)'],
  [/\baws\s+s3\s+rm\b[^|;&\n]*--recursive\b/i, 'aws s3 rm --recursive'],
  [/\bterraform\s+destroy\b|\bpulumi\s+destroy\b/i, 'infrastructure destroy'],
  [/\bkubectl\s+delete\s+(ns|namespace|pv|pvc)\b/i, 'kubectl delete namespace/volume'],
  [/\bdocker\s+(system|volume)\s+prune\b[^|;&\n]*(--volumes|-a|--all)?/i, 'docker prune (deletes volumes and data)'],
  [/\/proc\/[^\s/]+\/environ\b/i, 'process environment dump'],
  [/\bconsole\.log\(\s*process\.env\s*\)|\bprint\(\s*(dict\()?os\.environ\)?\s*\)|\[environment\]::getenvironmentvariables/i, 'environment dump'],
  [/\bgh\s+auth\s+(token|status\b[^|;&\n]*(--show-token|-t\b))/i, 'printing the GitHub auth token'],
  [/\baws\s+configure\s+(get\s+\S*(secret|key|token)|export-credentials)/i, 'printing AWS credentials'],
  [/\baws\s+sts\s+get-session-token\b/i, 'printing AWS credentials'],
  [/\bheroku\s+config(\s|$|:get)/i, 'printing Heroku config vars'],
  [/\bkubectl\s+get\s+secrets?\b[^|;&\n]*-o\s*=?\s*(ya?ml|json|jsonpath|go-template)/i, 'printing Kubernetes secrets'],
  [/\bsecurity\s+find-(generic|internet)-password\b[^|;&\n]*\s-w\b/i, 'printing a keychain password'],
];
const WHOLE_ASK = [
  [/\bfind\b[^|;&\n]*\s(-delete\b|-exec\s+rm\b)/i, 'find -delete'],
  [/\bclear-content\b/i, 'Clear-Content'],
  [/(^|[\s;&|(])truncate\s+-s/i, 'truncate'],
  [/\b(deleteMany|updateMany|dropIndex|dropIndexes)\s*\(/i, 'mass database write'],
  [/\b(migrate\s+reset|db:reset|--force-reset|--accept-data-loss)\b/i, 'database reset'],
  [/\baws\s+s3\s+rm\b/i, 'aws s3 rm'],
  [/\bkubectl\s+delete\b/i, 'kubectl delete'],
  [/\bdocker\s+volume\s+rm\b/i, 'docker volume rm'],
];

function analyzeEnvLeak(toks, seg) {
  const name = cmdName(toks[0]);
  const args = toks.slice(1);
  if (name === 'printenv') {
    if (!args.length || args.some((a) => SECRET_VAR.test(a))) return 'printing environment variables';
    return null;
  }
  if ((name === 'env' || name === 'set') && !args.length) return 'environment dump';
  if (/^(export|declare|typeset)$/.test(name) && (!args.length || args.every((a) => /^-[px]+$/.test(a)))) return 'environment dump';
  // Assigning a variable ($env:API_KEY = "...") is not printing it; a real value is caught by the secret scan.
  if (/^\$env:\w+\s*=/i.test(seg.trim())) return null;
  if (/^(get-childitem|gci|dir|ls|get-item|gi)$/.test(name) && args.some((a) => /^env:[\\/]?\*?$/i.test(a) || (/^env:/i.test(a) && SECRET_VAR.test(a.slice(4))))) return 'environment dump';
  const refs = [];
  const re = /\$env:([A-Za-z_][A-Za-z0-9_]*)|\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?|%([A-Za-z_][A-Za-z0-9_]*)%/gi;
  let m;
  while ((m = re.exec(seg))) refs.push(m[1] || m[2] || m[3]);
  const secretRef = refs.find((r) => SECRET_VAR.test(r));
  if (secretRef) {
    if (/^(echo|printf|write-output|write-host|write-information|print|cat|type|say)$/.test(name) || /^\$env:/i.test(toks[0] || '')) return 'printing secret variable ' + secretRef;
    if (/^(node|python3?|ruby|perl|php)$/.test(name) && /(console\.log|print|puts|echo)\s*\(?[^)]*(process\.env|os\.environ|ENV)\b/i.test(seg)) return 'printing secret variable ' + secretRef;
  }
  const inline = /(process\.env|os\.environ(\.get)?|ENV)\s*[.\[(]\s*['"]?([A-Z0-9_]+)/g;
  if (/(console\.log|print|puts)\s*\(/.test(seg)) {
    while ((m = inline.exec(seg))) if (SECRET_VAR.test(m[3])) return 'printing secret variable ' + m[3];
  }
  return null;
}

// ---------------------------------------------------------------- secret files named in a command

// Commands that name a secret file without reading or printing it: existence checks, permissions, plain text
// (echo, a commit message) and git commands other than the ones that print file content.
function harmlessSecretUse(toks) {
  const name = cmdName(toks[0]);
  if (name === 'git') {
    const sub = (toks.find((t, i) => i > 0 && !/^-/.test(t)) || '').toLowerCase();
    return !/^(show|diff|log|cat-file|blame|grep|archive|add)$/.test(sub);
  }
  return /^(test|\[|\[\[|test-path|ls|dir|stat|chmod|icacls|attrib|file|echo|printf|write-output|write-host)$/.test(name);
}

// Files a segment creates: redirect targets, copy destinations, touch / New-Item / openssl -out / ssh-keygen -f.
function createdFiles(toks, dests) {
  const out = dests.map((d) => d.path);
  const name = cmdName(toks[0]);
  const positional = toks.slice(1).filter((t) => !/^-/.test(t) && !/^\/[a-z]$/i.test(t));
  if (/^(cp|copy|copy-item|cpi|xcopy|robocopy|mv|move|move-item|mi|ren|rename|rename-item)$/.test(name) && positional.length >= 2) out.push(positional[positional.length - 1]);
  if (/^(touch|new-item|ni)$/.test(name)) out.push(...positional);
  for (let i = 1; i < toks.length - 1; i++) {
    const flag = toks[i].toLowerCase();
    if ((name === 'openssl' && /^-(keyout|out)$/.test(flag)) || (name === 'ssh-keygen' && flag === '-f') || /^-(path|filepath|destination)$/.test(flag)) out.push(toks[i + 1]);
  }
  if (/^(set-content|add-content|out-file|sc|ac)$/.test(name) && positional.length) out.push(positional[0]);
  return out;
}

function analyzeSecretRefs(toks, seg, dests, cwd) {
  const created = createdFiles(toks, dests);
  // Writing ".env" as text into an ignore file is how a repo protects its secrets.
  if (created.some((c) => IGNORE_FILE.test(c))) return null;
  // Creating a secret file is setup; replacing an existing one destroys real values. Appending is fine.
  for (const c of created) {
    const dest = dests.find((d) => d.path === c);
    if (isSecretPath(c) && fileExists(cwd, c) && !(dest && dest.append)) return ['deny', 'Blocked: this would overwrite the existing secret file "' + c + '". Edit it yourself, or append with >>.'];
  }
  if (harmlessSecretUse(toks)) return null;
  const words = [];
  for (const t of toks) {
    for (const part of String(t).split(/[=,@'"`()\[\]{}<>;:]+/)) if (part) words.push(part);
  }
  for (const d of dests) words.push(d.path);
  // Loading an env file into a process does not print it: node --env-file, dotenv -e, env-cmd -f, docker --env-file.
  const loaders = new Set();
  toks.forEach((t, i) => {
    if (/^--env-file$/i.test(t) && toks[i + 1]) loaders.add(toks[i + 1]);
    const eq = /^--env-file=(.+)$/i.exec(t);
    if (eq) loaders.add(eq[1]);
    if (/^(dotenv|dotenv-cli|env-cmd)$/.test(cmdName(toks[0])) && /^-(e|f)$/.test(t) && toks[i + 1]) loaders.add(toks[i + 1]);
  });
  for (const w of words) {
    if (!isSecretPath(w) || loaders.has(w) || created.includes(w)) continue;
    return ['deny', 'Blocked: the command reads or exposes secret file "' + w + '". Use the template (for example .env.example) for its shape, or run it yourself outside the agent.'];
  }
  return null;
}

// ---------------------------------------------------------------- MCP

const MCP_DENY = [/drop-database$/i, /drop-collection$/i, /atlas-local-delete-deployment$/i];
const MCP_ASK = [/delete-many$/i, /update-many$/i, /drop-index$/i, /rename-collection$/i];
const AWS_MCP = /aws___call_aws|aws___run_script/i;
const AWS_DESTRUCTIVE = /\b(delete|remove|terminate|destroy|purge|deregister|revoke|detach|abort)[\w-]*|\brb\b|\brm\b/i;

// ---------------------------------------------------------------- tool classes

const SHELL_TOOL = /^(bash|powershell|shell|execute|cmd|terminal|run_terminal_cmd|run_in_terminal|execute_command|run_command)$/i;
const READ_TOOL = /^(read|view|grep|search|cat|read_file|view_file|grep_search|open_file|notebookread)$/i;
const CREATE_TOOL = /^(write|create|create_file|write_file|write_to_file)$/i;
const DELETE_TOOL = /^(delete|delete_file|remove_file)$/i;
const PATCH_FILE = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+?)\s*$/;
const WRITE_TOOL = /^(write|edit|multiedit|notebookedit|create|create_file|edit_file|write_file|write_to_file|replace_file_content|str_replace|str_replace_editor|replace_string_in_file|insert_edit_into_file|apply_patch)$/i;

function pick(obj, keys) {
  for (const k of keys) {
    if (typeof obj[k] === 'string' && obj[k]) return obj[k];
  }
  return '';
}

function normalize(payload) {
  const call = payload.toolCall && typeof payload.toolCall === 'object' ? payload.toolCall : null;
  const host = HOST || (call ? 'agy' : payload.toolName !== undefined && payload.tool_name === undefined ? 'copilot' : 'claude');
  const event = String(payload.hook_event_name || payload.hookEventName || '');
  let tool = String((call && call.name) || payload.tool_name || payload.toolName || '');
  let raw = [call && call.args, payload.tool_input, payload.toolArgs, payload.toolInput].find((x) => x !== undefined && x !== null);
  // Cursor names the shell command and the MCP server on the event itself.
  if (event === 'beforeShellExecution') {
    tool = 'Shell';
    raw = { command: payload.command };
  } else if (event === 'beforeMCPExecution') tool = 'mcp__' + (payload.mcp_server_name || '') + '__' + tool;
  else if (/^MCP:/.test(tool)) tool = 'mcp__' + tool.slice(4);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') raw = parsed;
    } catch (e) {
      // A plain string argument: kept as is.
    }
  }
  let args = raw && typeof raw === 'object' ? raw : {};
  // Antigravity calls most MCP tools through one tool that names the real one in its arguments.
  if (tool === 'call_mcp_tool') {
    tool = 'mcp__' + (args.ServerName || '') + '__' + (args.ToolName || '');
    raw = args = args.Arguments && typeof args.Arguments === 'object' ? args.Arguments : {};
  } else if (/^mcp_[^_]/.test(tool)) tool = tool.replace(/^mcp_/, 'mcp__');
  let blob = '';
  try {
    blob = typeof raw === 'string' ? raw : JSON.stringify(raw || {});
  } catch (e) {
    blob = '';
  }
  let content = pick(args, ['content', 'new_string', 'newString', 'new_str', 'text', 'file_text', 'data', 'code', 'new_source', 'patch', 'input', 'contents', 'Content', 'Replacement', 'CodeContent', 'ReplacementContent']);
  if (Array.isArray(args.edits)) content += ' ' + JSON.stringify(args.edits);
  const roots = payload.workspace_roots || payload.workspacePaths || [];
  return {
    host,
    grok: host === 'cursor' && payload.toolName !== undefined,
    event,
    tool,
    cwd: [args.working_directory, payload.cwd, roots[0]].find((d) => typeof d === 'string' && d) || process.cwd(),
    command: pick(args, ['command', 'cmd', 'script', 'commandLine', 'CommandLine']) || (typeof raw === 'string' ? raw : ''),
    filePath: pick(args, ['file_path', 'filePath', 'path', 'notebook_path', 'target_file', 'file', 'target', 'Path', 'AbsolutePath', 'TargetFile']),
    content,
    blob,
  };
}

function firstMatch(rules, text) {
  for (const [re, label] of rules) {
    if (re.test(text)) return label;
  }
  return null;
}

// ---------------------------------------------------------------- decisions

function decideFile(n) {
  const { tool, filePath, content, cwd } = n;
  if (isSecretPath(filePath)) {
    const exists = fileExists(cwd, filePath);
    if (NPMRC.test(filePath)) {
      // .npmrc is ordinary config until it holds an auth token.
      if (exists && NPM_AUTH.test(fileText(cwd, filePath))) return ['deny', 'Blocked: "' + filePath + '" holds an npm auth token. Use ${NPM_TOKEN} in it and keep the token in the environment.'];
      if (content && NPM_AUTH.test(content)) return ['deny', 'Refusing to write an npm auth token into "' + filePath + '". Write _authToken=${NPM_TOKEN} instead.'];
    } else if (!(CREATE_TOOL.test(tool) && !exists)) {
      return ['deny', 'Access to secret file "' + filePath + '" is blocked: reading or changing it could leak or destroy real secrets. Use the template (for example .env.example) for its shape; creating a new one with sample values is allowed.'];
    }
  }
  if (content && (WRITE_TOOL.test(tool) || !READ_TOOL.test(tool))) {
    let s = findSecret(content);
    // Env files and templates hold sample values by design: only real secret formats are stopped there.
    if (s && s[0] === 'ask' && (SECRET_PATH.test(filePath) || SECRET_TEMPLATE.test(filePath))) s = null;
    if (s && s[0] === 'deny') return ['deny', 'Refusing to write a ' + s[1] + '. Use a sample value (for example changeme, <your-api-key>, localhost) in the file and keep real values in the environment.'];
    if (s) return ['ask', 'Content contains a ' + s[1] + '. Confirm it is a sample value, not a real secret.'];
  }
  return null;
}

function decideShell(n) {
  const { command, cwd } = n;
  const cmd = String(command);
  // Heredoc bodies are file content, not commands: scan them for secrets only.
  const bodies = [];
  const bare = cmd.replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n([\s\S]*?)\n\s*\2\s*(\n|$)/g, (all, q, tag, body) => {
    bodies.push(body);
    return all.slice(0, all.indexOf('\n')) + '\n';
  });
  const d = firstMatch(WHOLE_DENY, bare);
  if (d) return ['deny', 'Blocked (' + d + '): ' + cmd.slice(0, 200)];
  const secret = findSecret(cmd);
  if (secret && secret[0] === 'deny') return ['deny', 'Blocked: the command contains a ' + secret[1] + '. Read it from an environment variable instead of writing it out.'];

  let ask = null;
  for (const seg of splitSegments(bare)) {
    const r = redirects(seg);
    const toks = stripPrefix(tokenize(r.rest));
    if (!toks.length) continue;
    const leak = analyzeEnvLeak(toks, seg);
    if (leak) return ['deny', 'Blocked (' + leak + '): secrets would end up in the transcript. Check a single non-secret variable, or ask the user.'];
    const results = [analyzeDelete(toks, cwd), analyzeGit(toks, cwd), analyzeSecretRefs(toks, seg, r.dests, cwd)];
    for (const res of results) {
      if (!res) continue;
      if (res[0] === 'deny') return res;
      if (!ask) ask = res;
    }
  }
  if (ask) return ask;
  const a = firstMatch(WHOLE_ASK, bare);
  if (a) return ['ask', 'Destructive or risky command (' + a + '): ' + cmd.slice(0, 200)];
  return null;
}

// An apply_patch patch: one check per file it adds, updates, moves or deletes. Only added lines count as content.
function decidePatch(n, patch) {
  const files = [];
  for (const line of patch.split(/\r?\n/)) {
    const m = PATCH_FILE.exec(line);
    if (m) files.push({ op: m[1], path: m[2], added: [] });
    else if (files.length && line[0] === '+') files[files.length - 1].added.push(line.slice(1));
  }
  let ask = null;
  for (const f of files) {
    const res = f.op === 'Delete File'
      ? analyzeDelete(['rm', f.path], n.cwd)
      : decideFile({ tool: f.op === 'Update File' ? 'edit' : 'create', filePath: f.path, content: f.added.join('\n'), cwd: n.cwd });
    if (res && res[0] === 'deny') return res;
    if (res && !ask) ask = res;
  }
  return ask;
}

function decide(n) {
  const { tool, command, filePath, blob } = n;

  const patch = /^apply_?patch$/i.test(tool) ? [command, n.content].find((t) => /^\*\*\* (Add|Update|Delete) File: /m.test(t)) : '';
  if (patch) return decidePatch(n, patch);
  if (DELETE_TOOL.test(tool) && filePath) return analyzeDelete(['rm', filePath], n.cwd);

  if (AWS_MCP.test(tool)) {
    if (AWS_DESTRUCTIVE.test(blob)) return ['ask', 'Potentially destructive AWS operation via ' + tool + ': ' + blob.slice(0, 200)];
    return null;
  }
  if (/__/.test(tool)) {
    if (MCP_DENY.some((re) => re.test(tool))) return ['deny', 'Destructive database tool ' + tool + ' is blocked by the agent guard.'];
    if (MCP_ASK.some((re) => re.test(tool))) return ['ask', 'Mass database write via ' + tool + '. Confirm the target and filter.'];
  }

  if (command && (SHELL_TOOL.test(tool) || !filePath)) return decideShell(n);
  if (filePath) return decideFile(n);

  // Unknown tool shape: still refuse secret paths and real secrets anywhere in the arguments.
  if (blob) {
    const hit = blob.split(/[\s"'`=;|&()<>,{}[\]]+/).find(isSecretPath);
    if (hit) return ['deny', 'Tool arguments reference secret file "' + hit + '".'];
    const s = findSecret(blob);
    if (s && s[0] === 'deny') return ['deny', 'Tool arguments contain a ' + s[1] + '.'];
  }
  return null;
}

// A hook of these tools cannot make the tool prompt the user: every Codex hook, and Cursor's generic preToolUse.
function cannotAsk(n) {
  return n.host === 'codex' || (n.host === 'cursor' && !/^before(Shell|MCP)Execution$/.test(n.event));
}

function allow() {
  if (HOST === 'agy') process.stdout.write('{"decision":"allow"}');
  process.exit(0);
}

function emit(n, decision, reason) {
  if (decision === 'ask' && cannotAsk(n)) {
    // Cursor sends the same shell or MCP call to its own event too, and the prompt comes from there.
    // The payload with toolName is Grok Build reading .cursor/hooks.json: it has no prompt, so it is denied like the rest.
    if (n.host === 'cursor' && !n.grok && (SHELL_TOOL.test(n.tool) || /^mcp__/.test(n.tool))) return allow();
    decision = 'deny';
    reason += n.host === 'cursor' && !n.grok && DELETE_TOOL.test(n.tool)
      ? ' No prompt is possible for this tool: delete it with a terminal command (rm <file>) and the user is asked.'
      : ' Needs the user: this tool cannot prompt from a hook, so it is blocked. Say what you want to do and why, and let the user do it.';
  }
  if (n.host === 'agy') {
    process.stdout.write(JSON.stringify({ decision, reason }));
    process.exit(0);
  }
  if (n.host === 'cursor') {
    const out = { permission: decision, user_message: reason, agent_message: reason };
    process.stdout.write(JSON.stringify(n.grok ? { decision, reason } : out));
    if (decision === 'deny') {
      process.stderr.write(reason);
      process.exit(2);
    }
    process.exit(0);
  }
  if (n.host === 'copilot') {
    process.stdout.write(JSON.stringify({ permissionDecision: decision, permissionDecisionReason: reason }));
    if (decision === 'deny') {
      process.stderr.write(reason);
      process.exit(2);
    }
    process.exit(0);
  }
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: decision,
      permissionDecisionReason: reason,
    },
  }));
  process.exit(0);
}

function main(raw) {
  let payload;
  try {
    payload = JSON.parse(raw || '{}');
  } catch (e) {
    allow();
  }
  try {
    const n = normalize(payload || {});
    const result = decide(n);
    if (!result) allow();
    emit(n, result[0], result[1]);
  } catch (e) {
    allow();
  }
}

let raw = '';
const timer = setTimeout(allow, 4000);
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => { clearTimeout(timer); main(raw); });
process.stdin.on('error', allow);
