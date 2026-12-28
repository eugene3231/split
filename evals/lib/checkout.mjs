// What a grader can ask about the checkout an agent left behind.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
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
