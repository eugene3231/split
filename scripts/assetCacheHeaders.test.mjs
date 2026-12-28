import { expect, it } from 'vitest';
import { assetCacheHeaders } from './assetCacheHeaders.ts';

it('caches each hashed file by its exact path and nothing else', () => {
  const emitted = [];
  const bundle = Object.fromEntries(
    [
      'assets/index-DR1huY6A.js',
      'assets/index-DJ_VWN8F.css',
      'assets/lazy-a-b_c-9Z.js',
      'assets/plain.js',
      'index.html',
      'favicon.svg',
      '_redirects',
    ].map((file) => [file, {}]),
  );

  assetCacheHeaders.generateBundle.handler.call(
    { emitFile: (file) => emitted.push(file) },
    {},
    bundle,
  );

  // An exact match, so a wildcard or a rule for any other file fails here.
  expect(emitted).toEqual([
    {
      type: 'asset',
      fileName: '_headers',
      source: `/assets/index-DR1huY6A.js
  Cache-Control: public, max-age=31536000, immutable
/assets/index-DJ_VWN8F.css
  Cache-Control: public, max-age=31536000, immutable
/assets/lazy-a-b_c-9Z.js
  Cache-Control: public, max-age=31536000, immutable
`,
    },
  ]);
});
