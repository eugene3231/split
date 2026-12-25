#!/usr/bin/env node
// Runs every local check at once and prints only what failed. Calls the binaries directly, so git
// hooks work where pnpm is not on the PATH.
import { spawn } from 'node:child_process';
import { delimiter, resolve } from 'node:path';

const all = process.argv.includes('--all');
const root = resolve(import.meta.dirname, '..');

const checks = {
  typecheck: 'tsc -b',
  lint: 'eslint . --cache --cache-location node_modules/.cache/eslint/',
  format: 'prettier --check . --cache --log-level warn',
  build: 'vite build --logLevel warn',
  tests: all ? 'vitest run' : 'vitest run --changed origin/main --passWithNoTests',
};

const env = {
  ...process.env,
  PATH: `${resolve(root, 'node_modules/.bin')}${delimiter}${process.env.PATH}`,
  NODE_NO_WARNINGS: '1',
};

function run([name, command]) {
  const startedAt = Date.now();
  return new Promise((done) => {
    const child = spawn(command, { cwd: root, env, shell: true });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('close', (code) => {
      const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name} ${seconds}s`);
      done({ name, command, code, output });
    });
  });
}

const results = await Promise.all(Object.entries(checks).map(run));
const failed = results.filter(({ code }) => code !== 0);
for (const { name, command, output } of failed) {
  console.log(`\n--- ${name}: ${command}\n${output.trim()}`);
}
process.exit(failed.length ? 1 : 0);
