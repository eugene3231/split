#!/usr/bin/env node
// Runs every local check at once and prints only what failed. Calls the binaries directly, so git
// hooks work where pnpm is not on the PATH.
import { spawnSync } from 'node:child_process';
import { delimiter, resolve } from 'node:path';
import { runChild } from './runChild.mjs';

const root = resolve(import.meta.dirname, '..');

// Vitest finds no tests, and passes, when git cannot compare the branch with origin/main.
const comparable =
  spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: root }).status === 0;
const all = process.argv.includes('--all') || !comparable;

const checks = {
  typecheck: 'tsc -b',
  lint: 'eslint . --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
  // Without --cache, as in the commit hook, Prettier deletes the cache in its default location.
  format:
    'prettier --check . --cache --cache-location node_modules/.cache/prettier-check --log-level warn',
  build: 'vite build --logLevel warn',
  tests: all ? 'vitest run' : 'vitest run --changed origin/main --passWithNoTests',
};

const env = {
  ...process.env,
  PATH: `${resolve(root, 'node_modules/.bin')}${delimiter}${process.env.PATH}`,
  NODE_NO_WARNINGS: '1',
};

async function run([name, command]) {
  const startedAt = Date.now();
  const { code, output } = await runChild(command, [], { cwd: root, env, shell: true });
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name} ${seconds}s`);
  return { name, command, code, output };
}

const results = await Promise.all(Object.entries(checks).map(run));
const failed = results.filter(({ code }) => code !== 0);
for (const { name, command, output } of failed) {
  console.log(`\n--- ${name}: ${command}\n${output.trim()}`);
}
// process.exit() would cut off output that a pipe has not taken yet.
process.exitCode = failed.length ? 1 : 0;
