import { expect, it, vi } from 'vitest';
import { inlineWorkers } from './inlineWorkers.ts';

const buildWith = (...files) => {
  const error = vi.fn();
  const bundle = Object.fromEntries(files.map((file) => [file.fileName, file]));
  inlineWorkers.generateBundle.handler.call({ error }, {}, bundle);
  return error;
};

const page = [
  { type: 'chunk', fileName: 'assets/index-DR1huY6A.js' },
  { type: 'chunk', fileName: 'assets/lazy-a-b_c-9Z.js' },
  { type: 'asset', fileName: 'assets/index-DJ_VWN8F.css' },
  // A service worker has to be a file of its own.
  { type: 'asset', fileName: 'sw.js' },
];

it('fails the build when a worker is a file of its own, and says how to inline it', () => {
  const error = buildWith(...page, { type: 'asset', fileName: 'assets/task.worker-DFZLf4eU.js' });

  expect(error).toHaveBeenCalledExactlyOnceWith(
    "assets/task.worker-DFZLf4eU.js is a separate worker file. Import it with '?worker&inline'.",
  );
});

it('lets the scripts of the page, its styles and a service worker through', () => {
  expect(buildWith(...page)).not.toHaveBeenCalled();
});
