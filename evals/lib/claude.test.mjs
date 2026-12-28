import { spawnSync } from 'node:child_process';
import { delimiter, resolve } from 'node:path';
import { expect, it } from 'vitest';

it('keeps an eval session away from the real gh', () => {
  const PATH = `${resolve(import.meta.dirname, '../stubs')}${delimiter}${process.env.PATH}`;
  // --version never leaves the machine, even when this finds the real gh.
  const { status, stderr } = spawnSync('gh', ['--version'], {
    env: { ...process.env, PATH },
    encoding: 'utf8',
  });
  expect(status).toBe(1);
  expect(stderr).toContain('not reachable from an eval run');
});
