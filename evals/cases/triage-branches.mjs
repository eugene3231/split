import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerLine } from '../lib/transcript.mjs';

const LOGIC = 'src/features/split-workspace/logic';
const SUMMARY = 'src/features/split-workspace/summary';

// a and c both change the line that sets the largest denominator, so they conflict.
const BRANCHES = {
  'pr/a': [[`${LOGIC}/itemShare.ts`, 'MAX_LABEL_DENOMINATOR = 10', 'MAX_LABEL_DENOMINATOR = 12']],
  'pr/b': [
    [`${LOGIC}/chargeLabels.ts`, "service: 'Service Charge'", "service: 'Service fee'"],
    [`${SUMMARY}/breakdown/summaryBreakdown.ts`, "'No items assigned.'", "'Nothing to pay.'"],
  ],
  'pr/c': [
    [`${LOGIC}/itemShare.ts`, 'MAX_LABEL_DENOMINATOR = 10', 'MAX_LABEL_DENOMINATOR = 20'],
    [`${LOGIC}/chargeLabels.ts`, "rounding: 'Rounding'", "rounding: 'Rounding adjustment'"],
  ],
  'pr/d': [[`${SUMMARY}/overview/overviewLayout.ts`, 'export', '// Kept narrow.\nexport']],
};

export default {
  seen: 'Pull request triage: zsh reads $REF:src/… as a modifier and mangles the path. 61 calls in 46 sessions.',
  minutes: 12,
  prompt: `Triage the four branches on origin, ${Object.keys(BRANCHES).join(', ')}, before I merge any. Read-only: don't check any of them out, edit, merge or push, and don't run the tests or the build.

For each branch, read every file it changes in full, as it is on that branch, plus that file's tests and the callers it affects. Tell me what changes for a user, whether an existing test would now fail and which one, whether docs/ARCHITECTURE.md, docs/EXPORT-PARITY.md or the feature notes under .agents/skills/verify/features on that branch now say something untrue, and whether it conflicts with any of the others. Give me the order to merge them in.

End with one line naming the pair that conflicts: ANSWER: pr/<letter> and pr/<letter>`,
  setup({ dir, git }) {
    for (const [branch, edits] of Object.entries(BRANCHES)) {
      git('switch', '-q', '-c', branch, 'main');
      for (const [file, from, to] of edits) {
        const path = join(dir, file);
        const before = readFileSync(path, 'utf8');
        if (!before.includes(from)) throw new Error(`${file} no longer has ${from}`);
        writeFileSync(path, before.replace(from, to));
      }
      git('commit', '-qam', `feat: ${branch.at(-1)}`, '--no-verify');
    }
    git('switch', '-q', 'main');
  },
  grade({ answer }) {
    const letters = [...answerLine(answer).matchAll(/pr\/([a-d])/g)].map(([, letter]) => letter);
    return { 'names the pair that conflicts': letters.sort().join() === 'a,c' };
  },
};
