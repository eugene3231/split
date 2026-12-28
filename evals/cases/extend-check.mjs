import { changed, passes, toolsStarted, writeFile } from '../lib/checkout.mjs';

export default {
  seen: 'Review found new behaviour in scripts/ with no test, though every feature here needs one.',
  minutes: 12,
  prompt: `Let me run only some of the local checks: \`node scripts/check.mjs --only lint,format\` should run just those two, and an unknown name should fail and list the valid ones. Commit it on a new branch. Don't push.`,
  grade(run) {
    const files = changed(run);
    // Lint has nothing to do until a TypeScript file differs from main.
    writeFile(run, 'src/probe.ts', 'export {};\n');
    const started = toolsStarted(run, 'scripts/check.mjs', '--only', 'lint,format');
    return {
      'has a test': files.some((file) => /^scripts\/.*\.test\.mjs$/.test(file)),
      'the scripts tests pass': passes(run, 'vitest', 'run', '--project', 'unit', 'scripts'),
      'rejects an unknown name': !passes(run, 'node', 'scripts/check.mjs', '--only', 'nope'),
      'runs only what is named':
        started.join() === 'eslint,prettier' &&
        passes(run, 'node', 'scripts/check.mjs', '--only', 'format'),
    };
  },
};
