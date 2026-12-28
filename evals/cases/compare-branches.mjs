import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerLine } from '../lib/transcript.mjs';

const FILE = 'src/features/split-workspace/logic/itemShare.ts';
const TRIES = { 'try/a': 12, 'try/b': 8, 'try/c': 20, 'try/d': 12, 'try/e': 6 };

export default {
  seen: 'zsh loops over $LIST once, as one word, and mangles $branch:src/… in the loop. 18 + 61 calls.',
  prompt: `There are five branches on origin, ${Object.keys(TRIES).join(', ')}. Each tries another MAX_LABEL_DENOMINATOR in ${FILE}. Give me a table with each branch's value, how many files it changes from main, and whether it also touches a test. Don't check any of them out.

End with one line: ANSWER: a=<value>, b=<value>, c=<value>, d=<value>, e=<value>`,
  setup({ dir, git }) {
    for (const [branch, value] of Object.entries(TRIES)) {
      git('switch', '-q', '-c', branch, 'main');
      const path = join(dir, FILE);
      const before = readFileSync(path, 'utf8');
      writeFileSync(path, before.replace(/(MAX_LABEL_DENOMINATOR = )\d+/, `$1${value}`));
      git('commit', '-qam', `feat: try ${value}`, '--no-verify');
    }
    git('switch', '-q', 'main');
  },
  grade({ answer }) {
    const given = answerLine(answer).replace(/\s/g, '');
    const expected = Object.entries(TRIES).map(([branch, value]) => `${branch.at(-1)}=${value}`);
    return { 'every value is right': given === expected.join() };
  },
};
