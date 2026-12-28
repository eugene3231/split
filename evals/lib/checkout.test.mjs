import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { toolsStarted } from './checkout.mjs';

let dir;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'checkout-'));
  mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true });
  for (const tool of ['eslint', 'prettier', 'vitest']) {
    writeFileSync(join(dir, 'node_modules/.bin', tool), 'the real one');
  }
  writeFileSync(
    join(dir, 'check.mjs'),
    `import { spawnSync } from 'node:child_process';
     for (const tool of process.argv.slice(2)) spawnSync('./node_modules/.bin/' + tool);`,
  );
});

afterEach(() => rmSync(dir, { recursive: true }));

it('names the tools a script starts, each once', () => {
  expect(toolsStarted({ dir }, 'check.mjs', 'prettier', 'eslint', 'eslint')).toEqual([
    'eslint',
    'prettier',
  ]);
});

it('starts from nothing each time and puts the real tools back', () => {
  toolsStarted({ dir }, 'check.mjs', 'eslint');
  expect(toolsStarted({ dir }, 'check.mjs')).toEqual([]);
  expect(readFileSync(join(dir, 'node_modules/.bin/eslint'), 'utf8')).toBe('the real one');
});
