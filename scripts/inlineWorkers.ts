import type { Plugin } from 'vite';

// A worker in a file of its own is fetched when it is first needed. In a tab that was open during a
// deploy that file is gone, and on a bad connection it can stall, so the build fails instead.
export const inlineWorkers: Plugin = {
  name: 'inline-workers',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      // Vite emits a worker as an asset. Scripts of the page itself are chunks.
      const separate = Object.values(bundle)
        .filter(({ type, fileName }) => type === 'asset' && /^assets\/.+\.js$/.test(fileName))
        .map(({ fileName }) => fileName);
      if (separate.length === 0) return;
      this.error(
        `${separate.join(', ')} is a separate worker file. Import it with '?worker&inline'.`,
      );
    },
  },
};
