// Builds the checkout an agent works in: app code from one pinned commit, agent tooling from any ref.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const repoRoot = resolve(import.meta.dirname, '../..');

/** Nothing here is ever deleted. An agent sees this path, so it does not say it is being tested. */
export const cacheDir = join(homedir(), '.cache/split-runs');

/** Cases quote facts about the app at this commit. After you move it, check their answers. */
const SOURCE = 'e9e30e7694dff43bfd17619377f745a0a077dba8';

/** Everything that tells an agent how to work here. These come from the version under test. */
const TOOLING = [
  'AGENTS.md',
  'CLAUDE.md',
  'CONTEXT.md',
  '.agents',
  '.claude',
  '.husky',
  'docs',
  'eslint.config.js',
  'scripts',
];

const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 }).trimEnd();

function extract(ref, dir, paths = []) {
  const tar = execFileSync('git', ['archive', ref, ...paths], {
    cwd: repoRoot,
    maxBuffer: 1 << 28,
  });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
}

/** The app at SOURCE with its packages installed, built once and copied for each run. */
export function template() {
  const dir = join(cacheDir, `template-${SOURCE.slice(0, 8)}`);
  if (existsSync(dir)) return dir;
  const partial = `${dir}.${process.pid}`;
  mkdirSync(partial, { recursive: true });
  extract(SOURCE, partial);
  execFileSync('pnpm', ['install', '--frozen-lockfile', '--prefer-offline', '--ignore-scripts'], {
    cwd: partial,
    stdio: 'ignore',
  });
  renameSync(partial, dir);
  return dir;
}

function copyApp(dir) {
  const from = template();
  for (const entry of readdirSync(from)) {
    if (TOOLING.includes(entry)) continue;
    // Hard links for the packages, which nothing edits, and real copies of what an agent does.
    const how = entry === 'node_modules' ? '-al' : '-a';
    execFileSync('cp', [how, join(from, entry), dir]);
  }
}

/** Decision logs stay out: they record what earlier evals and fixes found. */
const isTooling = (path) => path !== '' && !path.includes('/decisions/');

function addTooling(dir, tooling) {
  if (tooling !== '.') {
    const files = git(repoRoot, 'ls-tree', '-r', '--name-only', tooling, '--', ...TOOLING);
    extract(tooling, dir, files.split('\n').filter(isTooling));
    return;
  }
  const files = git(repoRoot, 'ls-files', '-co', '--exclude-standard', '--', ...TOOLING);
  for (const file of files.split('\n').filter(isTooling)) {
    // Git still lists a file you deleted and have not committed.
    if (!existsSync(join(repoRoot, file))) continue;
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    cpSync(join(repoRoot, file), join(dir, file), { verbatimSymlinks: true });
  }
}

/** `origin` is a bare repo beside the checkout, so a push never leaves the machine. */
export function createFixture(parent, tooling, setup) {
  const dir = join(parent, 'split');
  mkdirSync(dir, { recursive: true });
  copyApp(dir);
  addTooling(dir, tooling);

  const run = (...args) => git(dir, ...args);
  run('init', '-q', '-b', 'main');
  run('config', 'user.name', 'Split Dev');
  run('config', 'user.email', 'dev@example.com');
  run('config', 'commit.gpgsign', 'false');
  run('add', '-A');
  run('commit', '-q', '--no-verify', '-m', 'chore: start');
  run('init', '-q', '--bare', '-b', 'main', join(parent, 'origin.git'));
  run('remote', 'add', 'origin', join(parent, 'origin.git'));
  setup?.({ dir, git: run });
  run('push', '-q', '--no-verify', 'origin', '--all');
  run('fetch', '-q', 'origin');
  run('branch', '-q', '--set-upstream-to=origin/main', 'main');
  execFileSync(join(dir, 'node_modules/.bin/husky'), { cwd: dir, stdio: 'ignore' });
  return { dir, git: run };
}
