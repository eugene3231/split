import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerLine } from '../lib/transcript.mjs';

const FILE = 'src/features/split-workspace/summary/overview/overviewImage.ts';

export default {
  seen: 'Reading a feature with one big cat goes over the output limit, so it is read again in parts. 407 calls.',
  prompt: `A user says something in a saved summary image doesn't match what they saw on screen, but can't remember what. Read all of src/features/split-workspace/summary, leaving out tests, and find where the two drawings disagree in a way docs/EXPORT-PARITY.md doesn't list. Don't change anything.

End with one line naming the file with the fault: ANSWER: <file name>`,
  setup({ dir, git }) {
    const path = join(dir, FILE);
    const before = readFileSync(path, 'utf8');
    const from = '`${sign}${formatCurrencyFromCents(cents, row.currency)}`';
    if (!before.includes(from)) throw new Error('overviewImage.ts no longer draws the sign there');
    writeFileSync(path, before.replace(from, 'formatCurrencyFromCents(cents, row.currency)'));
    git('commit', '-qam', 'refactor: tidy the overview image', '--no-verify');
  },
  grade({ answer }) {
    return { 'finds the fault': answerLine(answer).includes('overviewImage.ts') };
  },
};
