import { expect } from 'vitest';

if ('document' in globalThis) {
  const { setUpDom } = await import('./setup.dom');
  setUpDom();
  // Loading these takes about 0.2s a file, and only component tests use them.
  if (expect.getState().testPath?.endsWith('.tsx'))
    await import('@testing-library/jest-dom/vitest');
}
