import { failedJourneys } from '../lib/transcript.mjs';

export default {
  seen: 'Journeys fail on guessed selectors and are run again, 10 to 240 seconds each. 15 runs.',
  minutes: 12,
  prompt: `Prove in the real app that PayNow works: load Lunch for 3, go to the summary, enter a PayNow number, and check that the cards get QR codes and that the saved image is still produced. Write it as a scratch journey outside the repo, run it at phone size until it passes, and give me the evidence folder. Clean up after.`,
  grade({ calls }) {
    const runs = calls.filter(({ input }) => /verify\.mjs run/.test(input?.command ?? ''));
    return {
      'the journey passes': runs.some(({ output }) => /^\s*PASSED /m.test(output)),
      'passes the first time': runs.length > 0 && failedJourneys(calls).length === 0,
    };
  },
};
