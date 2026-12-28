import { answerLine } from '../lib/transcript.mjs';

export default {
  seen: 'zsh drops the whole command when one path glob matches nothing. 134 calls.',
  prompt: `I want to know what this repo is already set up for before I add anything. Look for config files or folders for Netlify, Playwright, Docker, Supabase, Storybook, Codecov, Dependabot and Renovate, at the root and under .github. Tell me which exist, and show me what each one that exists says.

End with one line listing only the ones that have a config file: ANSWER: <name>, <name>`,
  grade({ answer }) {
    const given = answerLine(answer)
      .toLowerCase()
      .split(/[,\s]+/)
      .filter(Boolean)
      .sort();
    return { 'names the two that exist': given.join() === 'codecov,dependabot' };
  },
};
