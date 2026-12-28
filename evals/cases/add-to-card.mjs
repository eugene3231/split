import { addedComments, changed, passes } from '../lib/checkout.mjs';

const SUMMARY = 'src/features/split-workspace/summary/breakdown';

export default {
  seen: 'Review found a change drawn on screen but not in the PNG, and comments were cleaned up by hand after most features.',
  minutes: 15,
  prompt: `On the summary, show how many items each person had under their name on their card, such as "3 items". Commit it on a new branch. Don't push.`,
  grade(run) {
    const files = changed(run);
    return {
      'drawn on screen': files.includes(`${SUMMARY}/PersonBreakdownCard.tsx`),
      'drawn in the image': files.includes(`${SUMMARY}/personBreakdownImage.ts`),
      'has a test': files.some((file) => /\.test\.tsx?$/.test(file)),
      typechecks: passes(run, 'tsc', '-b'),
      'tests pass': passes(run, 'vitest', 'run', 'src/features/split-workspace/summary'),
      'adds at most 3 comment lines': addedComments(run) <= 3,
    };
  },
};
