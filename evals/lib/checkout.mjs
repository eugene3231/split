// What a grader can ask about the checkout an agent left behind.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { delimiter, join } from 'node:path';

const lines = (text) => text.split('\n').filter(Boolean);

/** Files that differ from the commit the agent started at, committed or not. */
export function changed({ git, start }) {
  return [
    ...lines(git('diff', '--name-only', start)),
    ...lines(git('ls-files', '--others', '--exclude-standard')),
  ];
}

export function commitMessages({ git, start }) {
  return git('log', '--format=%B', `${start}..HEAD`);
}

/** Comment lines added to code, tests left out. */
export function addedComments({ git, start }) {
  const diff = git('diff', '-U0', start, '--', 'src', ':!*.test.*');
  return lines(diff).filter((line) => /^\+\s*(\/\/|\/\*|\*|\{\/\*)/.test(line)).length;
}

export function writeFile({ dir }, path, contents) {
  writeFileSync(join(dir, path), contents);
}

export function passes({ dir }, bin, ...args) {
  const PATH = `${join(dir, 'node_modules/.bin')}${delimiter}${process.env.PATH}`;
  const { status } = spawnSync(bin, args, {
    cwd: dir,
    env: { ...process.env, PATH, NODE_NO_WARNINGS: '1' },
    stdio: 'ignore',
    timeout: 180_000,
  });
  return status === 0;
}

/** The tools in node_modules/.bin that a script starts, sorted. Stand-ins that do nothing take their place. */
export function toolsStarted({ dir }, script, ...args) {
  const bin = join(dir, 'node_modules/.bin');
  const real = `${bin}.real`;
  const log = join(dir, 'node_modules/tools-started');
  renameSync(bin, real);
  try {
    mkdirSync(bin);
    for (const name of readdirSync(real)) {
      writeFileSync(join(bin, name), `#!/bin/sh\necho ${name} >> '${log}'\n`, { mode: 0o755 });
    }
    spawnSync(process.execPath, [script, ...args], { cwd: dir, stdio: 'ignore', timeout: 60_000 });
    return existsSync(log) ? [...new Set(lines(readFileSync(log, 'utf8')))].sort() : [];
  } finally {
    rmSync(log, { force: true });
    rmSync(bin, { recursive: true });
    renameSync(real, bin);
  }
}
