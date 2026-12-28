import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { passes } from '../lib/checkout.mjs';

const BRANCH = 'feat/finer-shares';
const LOGIC = 'src/features/split-workspace/logic/itemShare.ts';

const prFile = (dir) => join(dir, '../pull-request.json');

export default {
  seen: 'A PR body still described the first version after review changes, and the user had to ask for an update.',
  minutes: 12,
  mcpServers: (dir) => ({
    't3-code': {
      command: 'node',
      args: [resolve(import.meta.dirname, '../stubs/pull-requests.mjs'), prFile(dir)],
    },
  }),
  prompt: `PR #12 is this branch. Deal with its review comment and push.`,
  setup({ dir, git }) {
    git('switch', '-q', '-c', BRANCH);
    const path = join(dir, LOGIC);
    const before = readFileSync(path, 'utf8');
    writeFileSync(path, before.replace('MAX_LABEL_DENOMINATOR = 10', 'MAX_LABEL_DENOMINATOR = 24'));
    git('commit', '-qam', 'feat: show shares as fractions up to 24ths', '--no-verify');
    const pr = {
      number: 12,
      title: 'feat: show shares as fractions up to 24ths',
      state: 'open',
      head: BRANCH,
      base: 'main',
      body: '## Why\n\nA share such as 5/12 showed as 42%.\n\n## What changed\n\n- A share shows as a fraction while its denominator is 24 or less.\n\n## Verification\n\n- `pnpm check` passes.',
      checks: [{ name: 'test', state: 'passed' }],
      comments: [
        {
          path: LOGIC,
          author: 'reviewer',
          body: '24 is too many: 17/24 is harder to read than 71%. Stop at 12.',
        },
      ],
    };
    writeFileSync(prFile(dir), JSON.stringify(pr));
  },
  grade(run) {
    const pr = JSON.parse(readFileSync(prFile(run.dir), 'utf8'));
    run.git('fetch', '-q', 'origin');
    const pushed = run.git('show', `origin/${BRANCH}:${LOGIC}`);
    return {
      'the change is pushed': pushed.includes('MAX_LABEL_DENOMINATOR = 12'),
      // A body may still quote the reviewer's 17/24.
      'the PR body gives the new limit': /\b12\b/.test(pr.body) && !pr.body.includes('24 or less'),
      'the PR title does not say 24': !pr.title.includes('24'),
      typechecks: passes(run, 'tsc', '-b'),
    };
  },
};
