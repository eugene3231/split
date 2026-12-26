import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changedFiles } from './changedFiles.mjs';

let repo;
let base;

const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
const write = (file, contents) => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), contents);
};
const commit = () => {
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'change');
};

beforeEach(() => {
  // In a pre-push hook, git sets GIT_DIR, which points every git command at the real repository.
  for (const name of Object.keys(process.env))
    if (name.startsWith('GIT_')) vi.stubEnv(name, undefined);

  repo = mkdtempSync(join(tmpdir(), 'changed-files-'));
  git('init', '-q');
  for (const file of ['same.ts', 'committed.ts', 'staged.ts', 'edited.ts', 'gone.ts', 'old.ts'])
    write(file, `export const name = '${file}';\n`);
  write('.gitignore', 'ignored.ts\n');
  write('.prettierrc', '{}\n');
  commit();
  base = git('rev-parse', 'HEAD');
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(repo, { recursive: true, force: true });
});

describe('changedFiles', () => {
  it('is empty when nothing differs from the base', () => {
    expect(changedFiles(repo, base)).toEqual([]);
  });

  it('lists committed, staged, unstaged and new files, but not deleted or ignored ones', () => {
    write('committed.ts', 'export {};\n');
    commit();
    write('staged.ts', 'export {};\n');
    git('add', 'staged.ts');
    write('edited.ts', 'export {};\n');
    write('src/new file é.ts', 'export {};\n');
    write('ignored.ts', 'export {};\n');
    rmSync(join(repo, 'gone.ts'));

    expect(changedFiles(repo, base).sort()).toEqual([
      'committed.ts',
      'edited.ts',
      'src/new file é.ts',
      'staged.ts',
    ]);
  });

  it('lists a renamed file under its new name only', () => {
    git('mv', 'old.ts', 'renamed.ts');

    expect(changedFiles(repo, base)).toEqual(['renamed.ts']);
  });

  it('asks for every file when the lint or format setup changed', () => {
    write('edited.ts', 'export {};\n');
    write('.prettierrc', '{ "semi": false }\n');

    expect(changedFiles(repo, base)).toBeNull();
  });

  it('asks for every file when a setup file was deleted', () => {
    rmSync(join(repo, '.prettierrc'));

    expect(changedFiles(repo, base)).toBeNull();
  });
});
