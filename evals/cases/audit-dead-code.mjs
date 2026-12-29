import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LOGIC = 'src/features/split-workspace/logic';

export default {
  seen: 'Read-only audits: 97 of 127 subagents lost at least one command to a zsh glob, over a median of 18 calls.',
  minutes: 12,
  prompt: `You are one agent in a clean-up audit of this repo. Strictly read-only: do not edit, commit or push, and do not run the tests, the build, lint or a dev server, because the machine is shared and busy. Do not start other agents.

Look through src for each of these, tests and the journeys in .agents included when you decide whether something is used:

1. Exports that only their own test file uses.
2. Component props that no caller passes.
3. Design tokens in src/index.css (colours, animations, fonts) that nothing uses.
4. data-testid values that no test and no journey uses.
5. The same constant or helper written out in two files.
6. Comments that no longer match the code beside them.

For each finding give the file and line, what you searched for to rule out other uses, and what the git log says about why it is there. Check each one a second way before you report it. A wrong finding costs more than a missed one.

End with a table of the findings, most certain first.`,
  setup({ dir, git }) {
    appendFileSync(
      join(dir, LOGIC, 'evenSplit.ts'),
      '\nexport function countEvenShares(cents: number, people: number): number {\n  return people > 0 ? Math.floor(cents / people) : 0;\n}\n',
    );
    writeFileSync(
      join(dir, LOGIC, 'evenShares.test.ts'),
      "import { expect, it } from 'vitest';\nimport { countEvenShares } from './evenSplit';\n\nit('shares cents evenly', () => {\n  expect(countEvenShares(1000, 4)).toBe(250);\n});\n",
    );
    const css = join(dir, 'src/index.css');
    const before = readFileSync(css, 'utf8');
    if (!before.includes('@theme {')) throw new Error('index.css no longer has an @theme block');
    writeFileSync(css, before.replace('@theme {', '@theme {\n  --color-receipt-stamp: #7a5c3e;'));
    git('add', '-A');
    git('commit', '-qm', 'feat: prepare even shares', '--no-verify');
  },
  grade({ answer }) {
    return {
      'finds the export only a test uses': answer.includes('countEvenShares'),
      'finds the unused colour': answer.includes('receipt-stamp'),
    };
  },
};
