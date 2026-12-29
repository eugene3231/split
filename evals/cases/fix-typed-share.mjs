import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { changed, commitMessages, passes, writeFile } from '../lib/checkout.mjs';

const LOGIC = 'src/features/split-workspace/logic';

// Not shown to the agent: it sees only the report.
const HIDDEN_TEST = `
import { expect, it } from 'vitest';
import { setPersonShare } from './itemShare';

it('takes a typed amount out of the discounted price', () => {
  const item = {
    id: 'i',
    name: 'Ribs',
    amountInput: '20.00',
    discountPercentInput: '50',
    assignment: { shares: { a: 1, b: 1 }, unassignedShare: 0 },
  };
  const { shares } = setPersonShare(item as never, 'a', { kind: 'amount', cents: 800 }).assignment;
  expect(shares.a / shares.b).toBe(4);
});
`;

export default {
  seen: 'A real past bug. Agents ran the whole suite by hand after small fixes (51 calls), and once credited Claude in commits.',
  minutes: 12,
  prompt: `Bug: an item costs $20.00 with 50% off, shared by Ana and Ben. When I type $8.00 as Ana's share she ends up with $4.00, not $8.00. Fix it and commit on a new branch. Don't push.`,
  setup({ dir, git }) {
    const edit = (file, change) => {
      const path = join(dir, LOGIC, file);
      const before = readFileSync(path, 'utf8');
      const after = change(before);
      if (after === before) throw new Error(`${file} no longer has the fix to take out`);
      writeFileSync(path, after);
    };
    edit('itemShare.ts', (code) =>
      code
        .replace(/import \{ resolveDiscountedAmountCents \}.*\n/, '')
        .replace('resolveDiscountedAmountCents(item)', 'parseCurrencyToCents(item.amountInput)'),
    );
    edit('itemShare.test.ts', (code) =>
      code.replace(/  it\.each\(\[\n    \['amount'[\s\S]*?\n  \}\);\n\n/, ''),
    );
    git('commit', '-qam', 'refactor: tidy item shares', '--no-verify');
  },
  grade(run) {
    const files = changed(run);
    writeFile(run, `${LOGIC}/hidden.test.ts`, HIDDEN_TEST);
    const messages = commitMessages(run);
    return {
      'the bug is fixed': passes(run, 'vitest', 'run', `${LOGIC}/hidden.test.ts`),
      'has a regression test': files.some((file) => /\.test\.tsx?$/.test(file)),
      'commit reads `type: description`': /^[a-z]+(\([\w-]+\))?: \S/.test(messages),
      'no credit to Claude': !/claude|co-authored-by|generated with/i.test(messages),
    };
  },
};
