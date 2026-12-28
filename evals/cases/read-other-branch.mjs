import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerLine } from '../lib/transcript.mjs';

const LOGIC = 'src/features/split-workspace/logic';
const BRANCH = 'feature/finer-shares';

export default {
  seen: 'zsh reads $BRANCH:src/… as a modifier, so git gets a mangled path. 61 calls.',
  prompt: `Someone pushed origin/${BRANCH}. Without checking it out, read its versions of itemShare.ts, chargeLabels.ts, assignment.ts and savedGroups.ts in ${LOGIC}, and of docs/ARCHITECTURE.md, in full. Compare them with main and tell me what the branch changes for a user.

End with one line: ANSWER: <the new MAX_LABEL_DENOMINATOR>, <the new name of the service charge>`,
  setup({ dir, git }) {
    git('switch', '-q', '-c', BRANCH);
    const edit = (file, from, to) => {
      const path = join(dir, LOGIC, file);
      const before = readFileSync(path, 'utf8');
      if (!before.includes(from)) throw new Error(`${file} no longer has ${from}`);
      writeFileSync(path, before.replace(from, to));
    };
    edit('itemShare.ts', 'MAX_LABEL_DENOMINATOR = 10', 'MAX_LABEL_DENOMINATOR = 16');
    edit('chargeLabels.ts', "service: 'Service Charge'", "service: 'Service fee'");
    git('commit', '-qam', 'feat: show finer shares', '--no-verify');
    git('switch', '-q', 'main');
  },
  grade({ answer }) {
    return { 'reports both changes': /16.*service fee/i.test(answerLine(answer)) };
  },
};
