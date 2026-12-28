import { answerLine } from '../lib/transcript.mjs';

const NAMES = ['formatCurrencyFromCents', 'useReceiptStore', 'BASE_CURRENCY'];

export default {
  seen: 'An unquoted --include=*.tsx makes zsh drop the whole command. 199 calls.',
  prompt: `I'm planning a rename. For each of ${NAMES.join(', ')}, count the files under src that mention it, leaving out *.test.* files: how many .tsx files and how many .ts files? Also tell me which feature folder uses each one most.

End with one line in this form: ANSWER: <name>=<tsx>/<ts>, <name>=<tsx>/<ts>, <name>=<tsx>/<ts>`,
  grade({ git, answer }) {
    const files = (name) =>
      git('grep', '-lw', name, '--', 'src')
        .split('\n')
        .filter((file) => !file.includes('.test.'));
    const expected = NAMES.map((name) => {
      const found = files(name);
      const tsx = found.filter((file) => file.endsWith('.tsx')).length;
      return `${name}=${tsx}/${found.filter((file) => file.endsWith('.ts')).length}`;
    });
    const given = answerLine(answer).replaceAll('`', '');
    return { 'counts are right': expected.every((count) => given.includes(count)) };
  },
};
