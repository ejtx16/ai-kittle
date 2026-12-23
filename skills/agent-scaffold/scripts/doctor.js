#!/usr/bin/env node
/*
 * agent-scaffold doctor.js
 * Check that this computer has what the plugin and the AI tools need, on Windows, macOS, Linux and WSL.
 * Changes nothing. Prints JSON: { ready, platform, checks[], counts }.
 *
 *   node doctor.js [<repo>]
 *
 * Each check: { id, label, status: ok | warn | fail | info, found, need, why, fix }.
 *   fail - the plugin cannot work until it is fixed (ready = false)
 *   warn - one feature will not work (for example commits without a git identity)
 *   info - worth knowing, nothing to do now
 * `fix` is written for this operating system and is never run by this script.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';

// On Windows the CLIs are .cmd shims that need a shell, so arguments with spaces are quoted by hand.
function run(cmd, args, timeout) {
  const argv = WIN ? args.map((a) => (/[\s"&|<>^]/.test(a) ? '"' + a.replace(/"/g, '\\"') + '"' : a)) : args;
  const r = spawnSync(cmd, argv, { shell: WIN, encoding: 'utf8', timeout: timeout || 15000, windowsHide: true });
  const out = (r.stdout || '').trim();
  return { ok: r.status === 0, out, err: (r.stderr || '').trim(), first: (out.split(/\r?\n/)[0] || '').trim() };
}

function version(text) {
  const m = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(text || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
}

function atLeast(v, min) {
  if (!v) return false;
  for (let i = 0; i < 3; i++) {
    if ((v[i] || 0) !== (min[i] || 0)) return (v[i] || 0) > (min[i] || 0);
  }
  return true;
}

// One fix text per operating system.
function fix(parts) {
  if (WIN) return parts.win || parts.all || '';
  if (MAC) return parts.mac || parts.unix || parts.all || '';
  return parts.linux || parts.unix || parts.all || '';
}

function isWsl() {
  if (process.platform !== 'linux') return false;
  try {
    return /microsoft|wsl/i.test(fs.readFileSync('/proc/version', 'utf8'));
  } catch (e) {
    return false;
  }
}

function shellName() {
  if (WIN) return process.env.MSYSTEM ? 'Git Bash' : 'PowerShell or Command Prompt';
  return path.basename(process.env.SHELL || 'sh');
}

const NODE_FIX = {
  win: 'Install the LTS version from https://nodejs.org (or run: winget install OpenJS.NodeJS.LTS), then close and reopen the terminal.',
  mac: 'Install the LTS version from https://nodejs.org (or run: brew install node), then close and reopen the terminal.',
  linux: 'Install nvm (https://github.com/nvm-sh/nvm), then run: nvm install --lts. Distribution packages are often too old.',
};
const GIT_FIX = {
  win: 'Install Git for Windows from https://git-scm.com/downloads (or run: winget install Git.Git), then close and reopen the terminal.',
  mac: 'Run: xcode-select --install (or: brew install git).',
  linux: 'Run: sudo apt install git (Ubuntu, Debian), sudo dnf install git (Fedora) or sudo pacman -S git (Arch).',
};

async function reachable(url) {
  if (typeof fetch !== 'function') return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: ctrl.signal });
    return res.status < 500;
  } catch (e) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function doctor(repo) {
  const root = path.resolve(repo || '.');
  const checks = [];
  const add = (c) => checks.push(Object.assign({ found: '', need: '', why: '', fix: '' }, c));
  const wsl = isWsl();

  add({
    id: 'os',
    label: 'Operating system',
    status: 'info',
    found: (WIN ? 'Windows' : MAC ? 'macOS' : wsl ? 'Linux (WSL)' : 'Linux') + ' ' + os.release() + ' ' + process.arch + ', shell: ' + shellName(),
    why: wsl ? 'Inside WSL, install Node.js, git and the AI tools inside WSL too; Windows copies are not used here.' : '',
  });

  // Node.js: the plugin's scripts and every guard hook run on it, found through PATH.
  const running = version(process.version);
  const pathNode = run('node', ['--version']);
  const nodeV = version(pathNode.first) || running;
  if (!atLeast(nodeV, [18, 0, 0])) {
    add({ id: 'node', label: 'Node.js', status: 'fail', found: pathNode.first || process.version, need: '18 or newer', why: 'The plugin scripts and the safety guard run on Node.js.', fix: fix(NODE_FIX) });
  } else if (!pathNode.ok) {
    add({ id: 'node', label: 'Node.js', status: 'fail', found: process.version + ' (not on PATH)', need: '"node" on PATH', why: 'The guard hooks start "node" by name; without it on PATH they do not run.', fix: fix(NODE_FIX) });
  } else {
    add({ id: 'node', label: 'Node.js', status: 'ok', found: pathNode.first, need: '18 or newer' });
    if (!atLeast(nodeV, [22, 13, 0])) {
      add({ id: 'node-tools', label: 'Node.js for agent-tools', status: 'info', found: pathNode.first, need: '20+ for Playwright CLI, 22.13+ for Context7 CLI', why: 'Only needed if you install those helpers with agent-tools.', fix: fix(NODE_FIX) });
    }
  }

  const npm = run('npm', ['--version']);
  add(npm.ok
    ? { id: 'npm', label: 'npm', status: 'ok', found: npm.first }
    : { id: 'npm', label: 'npm', status: 'warn', need: 'installed with Node.js', why: 'Needed to install Claude Code, Copilot CLI and the agent-tools helpers.', fix: fix(NODE_FIX) });

  // git: the scaffold reads remotes, the guard checks what git would stage, the sub-agent fixes conflicts.
  const git = run('git', ['--version']);
  if (!git.ok) {
    add({ id: 'git', label: 'git', status: 'fail', need: '2.x', why: 'Projects, the guard and the git-reconciler helper all use git.', fix: fix(GIT_FIX) });
  } else {
    add({ id: 'git', label: 'git', status: atLeast(version(git.first), [2, 20, 0]) ? 'ok' : 'warn', found: git.first, need: '2.20 or newer', fix: atLeast(version(git.first), [2, 20, 0]) ? '' : fix(GIT_FIX) });
    const name = run('git', ['config', '--get', 'user.name']);
    const email = run('git', ['config', '--get', 'user.email']);
    if (!name.out || !email.out) {
      add({ id: 'git-identity', label: 'git name and email', status: 'warn', found: (name.out ? 'name set' : 'no name') + ', ' + (email.out ? 'email set' : 'no email'), why: 'Without them git refuses to commit.', fix: 'Run: git config --global user.name "Your Name"  and  git config --global user.email "you@example.com"' });
    } else {
      add({ id: 'git-identity', label: 'git name and email', status: 'ok', found: 'set' });
    }
  }

  // The AI tools: at least one is needed.
  const claude = run('claude', ['--version'], 20000);
  const copilot = run('copilot', ['--version'], 20000);
  const none = !claude.ok && !copilot.ok;
  add(claude.ok
    ? { id: 'claude', label: 'Claude Code', status: 'ok', found: claude.first }
    : { id: 'claude', label: 'Claude Code', status: none ? 'fail' : 'info', found: 'not installed', need: none ? 'Claude Code or Copilot CLI' : '', why: none ? 'The plugin runs inside an AI tool.' : 'Optional: you use Copilot CLI.', fix: 'Run: npm install -g @anthropic-ai/claude-code, then: claude' });
  add(copilot.ok
    ? { id: 'copilot', label: 'GitHub Copilot CLI', status: 'ok', found: copilot.first }
    : { id: 'copilot', label: 'GitHub Copilot CLI', status: none ? 'fail' : 'info', found: 'not installed', need: none ? 'Claude Code or Copilot CLI' : '', why: none ? 'The plugin runs inside an AI tool.' : 'Optional: you use Claude Code.', fix: 'Run: npm install -g @github/copilot, then: copilot' });

  // Other AI tools agent-tools can set helpers up for. Optional, so listed only when found.
  const others = [
    { id: 'cursor', label: 'Cursor CLI', cmd: 'cursor-agent' },
    { id: 'agy', label: 'Antigravity CLI', cmd: 'agy' },
    { id: 'codex', label: 'OpenAI Codex CLI', cmd: 'codex' },
  ];
  for (const o of others) {
    const r = run(o.cmd, ['--version'], 20000);
    if (!r.ok) continue;
    // Tested on Windows: Codex 0.140 and older load the hooks file but never run it, so the guard would be off there.
    const noHooks = WIN && o.id === 'codex' && !atLeast(version(r.first), [0, 141, 0]);
    add(noHooks
      ? { id: o.id, label: o.label, status: 'warn', found: r.first, need: '0.141 or newer', why: 'Older versions on Windows do not run hooks, so the safety guard does nothing in Codex.', fix: 'Run: npm install -g @openai/codex@latest' }
      : { id: o.id, label: o.label, status: 'ok', found: r.first });
  }

  if (WIN) {
    // Claude Code on Windows runs its shell commands and hooks through Git Bash.
    if (claude.ok) {
      const candidates = [process.env.CLAUDE_CODE_GIT_BASH_PATH, 'C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe', path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'bin', 'bash.exe')].filter(Boolean);
      const bash = candidates.find((p) => fs.existsSync(p));
      add(bash
        ? { id: 'git-bash', label: 'Git Bash (for Claude Code)', status: 'ok', found: bash }
        : { id: 'git-bash', label: 'Git Bash (for Claude Code)', status: 'warn', found: 'not found', why: 'Claude Code on Windows runs commands and hooks through Git Bash.', fix: 'Install Git for Windows (https://git-scm.com/downloads). If it is installed somewhere else, set CLAUDE_CODE_GIT_BASH_PATH to its bash.exe.' });
    }
    // npm puts .ps1 launchers for claude and copilot; a Restricted policy blocks them in PowerShell.
    const policy = run('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Get-ExecutionPolicy'], 20000);
    const p = policy.first;
    if (/^(Restricted|AllSigned)$/i.test(p)) {
      add({ id: 'ps-policy', label: 'PowerShell script policy', status: 'warn', found: p, need: 'RemoteSigned', why: 'PowerShell refuses to start claude, copilot and other npm tools ("running scripts is disabled on this system").', fix: 'In PowerShell run: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned' });
    } else if (p) {
      add({ id: 'ps-policy', label: 'PowerShell script policy', status: 'ok', found: p });
    }
  }

  // GitHub CLI: optional, used by the git-reconciler helper for pull requests.
  const gh = run('gh', ['--version']);
  if (!gh.ok) {
    add({ id: 'gh', label: 'GitHub CLI (gh)', status: 'info', found: 'not installed', why: 'Optional: the git-reconciler helper uses it to check pull requests.', fix: fix({ win: 'Run: winget install GitHub.cli, then: gh auth login', mac: 'Run: brew install gh, then: gh auth login', linux: 'Install from https://cli.github.com, then: gh auth login' }) });
  } else {
    const auth = run('gh', ['auth', 'status']);
    add({ id: 'gh', label: 'GitHub CLI (gh)', status: auth.ok ? 'ok' : 'info', found: gh.first + (auth.ok ? ', signed in' : ', not signed in'), fix: auth.ok ? '' : 'Run: gh auth login' });
  }

  // Network: installing and updating the plugin downloads it from GitHub.
  const net = await reachable('https://raw.githubusercontent.com/');
  if (net === false) add({ id: 'network', label: 'Internet access to GitHub', status: 'warn', found: 'unreachable', why: 'Installing and updating the plugin downloads it from GitHub.', fix: 'Check your connection, VPN or proxy (set HTTPS_PROXY if your company uses one).' });
  else if (net) add({ id: 'network', label: 'Internet access to GitHub', status: 'ok', found: 'reachable' });

  // The project folder.
  const inside = run('git', ['-C', root, 'rev-parse', '--show-toplevel']);
  add({ id: 'project', label: 'Project folder', status: 'info', found: root.replace(/\\/g, '/') + (inside.ok ? ' (git repository)' : ' (not a git repository yet)'), fix: inside.ok ? '' : 'Optional: run git init here to track changes.' });

  const counts = { ok: 0, warn: 0, fail: 0, info: 0 };
  for (const c of checks) counts[c.status]++;
  return { ready: counts.fail === 0, platform: process.platform + (wsl ? ' (wsl)' : ''), counts, checks };
}

module.exports = { doctor };

if (require.main === module) {
  doctor(process.argv[2])
    .then((r) => process.stdout.write(JSON.stringify(r, null, 2) + '\n'))
    .catch((e) => {
      process.stderr.write('doctor.js error: ' + e.message + '\n');
      process.exit(1);
    });
}
