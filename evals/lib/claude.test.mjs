import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { stopApps } from './claude.mjs';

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

it("asks the checkout's own verify kit to stop its servers", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'claude-'));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  const scripts = join(dir, '.agents/skills/verify/scripts');
  mkdirSync(scripts, { recursive: true });
  writeFileSync(
    join(scripts, 'verify.mjs'),
    "import { writeFileSync } from 'node:fs'; writeFileSync(process.argv[2], '');",
  );

  await stopApps(dir);

  expect(existsSync(join(dir, 'cleanup'))).toBe(true);
});
