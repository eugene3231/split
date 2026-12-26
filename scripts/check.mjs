#!/usr/bin/env node
// Runs every local check at once and prints only what failed. Calls the binaries directly, so git
// hooks work where pnpm is not on the PATH.
import { spawnSync } from 'node:child_process';
import { delimiter, resolve } from 'node:path';
import { changedFiles } from './changedFiles.mjs';
import { runChild } from './runChild.mjs';

const root = resolve(import.meta.dirname, '..');

// Vitest finds no tests, and passes, when git cannot compare the branch with origin/main.
const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], {
  cwd: root,
  encoding: 'utf8',
});
const all = process.argv.includes('--all') || mergeBase.status !== 0;

// Lint rules and formatting look at one file at a time, and main has passed both, so a file that is
// the same as on main needs neither.
const changed = all ? null : changedFiles(root, mergeBase.stdout.trim());
const targets = (pattern) => (changed ? changed.filter((file) => pattern.test(file)) : ['.']);
const lintTargets = targets(/\.tsx?$/);
const formatTargets = targets(/./);

const checks = {
  typecheck: ['tsc -b'],
  lint: lintTargets.length > 0 && [
    'eslint --no-warn-ignored --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
    lintTargets,
  ],
  // Without --cache, as in the commit hook, Prettier deletes the cache in its default location.
  format: formatTargets.length > 0 && [
    'prettier --check --ignore-unknown --cache --cache-location node_modules/.cache/prettier-check --log-level warn',
    formatTargets,
  ],
  build: ['vite build --logLevel warn'],
  tests: [all ? 'vitest run' : 'vitest run --changed origin/main --passWithNoTests'],
};

const env = {
  ...process.env,
  PATH: `${resolve(root, 'node_modules/.bin')}${delimiter}${process.env.PATH}`,
  NODE_NO_WARNINGS: '1',
};

async function run([name, check]) {
  if (!check) {
    console.log(`ok   ${name} (no files changed)`);
    return { name, code: 0 };
  }
  const [command, files = []] = check;
  const [bin, ...options] = command.split(' ');
  const startedAt = Date.now();
  const { code, output } = await runChild(bin, [...options, ...files], { cwd: root, env });
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name} ${seconds}s`);
  return { name, command: [command, ...files].join(' '), code, output };
}

const results = await Promise.all(Object.entries(checks).map(run));
const failed = results.filter(({ code }) => code !== 0);
for (const { name, command, output } of failed) {
  console.log(`\n--- ${name}: ${command}\n${output.trim()}`);
}
// process.exit() would cut off output that a pipe has not taken yet.
process.exitCode = failed.length ? 1 : 0;
