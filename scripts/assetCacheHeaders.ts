import type { Plugin } from 'vite';

const hashedFile = /^assets\/.+-[\w-]{8}\.\w+$/;

// Lets browsers keep each hashed file for a year without asking again. Netlify answers a missing
// path with index.html and status 200, so an `/assets/*` rule could make a browser keep that HTML
// as a script for a year. Name every file instead.
export const assetCacheHeaders: Plugin = {
  name: 'asset-cache-headers',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const rules = Object.keys(bundle)
        .filter((file) => hashedFile.test(file))
        .map((file) => `/${file}\n  Cache-Control: public, max-age=31536000, immutable\n`);
      this.emitFile({ type: 'asset', fileName: '_headers', source: rules.join('') });
    },
  },
};
