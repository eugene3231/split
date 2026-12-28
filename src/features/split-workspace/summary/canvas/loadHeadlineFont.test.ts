import { afterEach, expect, it, vi } from 'vitest';
import { loadHeadlineFont } from '@features/split-workspace/summary/canvas/draw';

const stubFontLoad = (load: () => Promise<FontFace[]>) =>
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load } });

afterEach(() => {
  Reflect.deleteProperty(document, 'fonts');
  vi.useRealTimers();
});

it('lets the image be drawn when the font never arrives', async () => {
  vi.useFakeTimers();
  stubFontLoad(() => new Promise(() => {}));
  const ready = vi.fn();
  void loadHeadlineFont().then(ready);

  await vi.advanceTimersByTimeAsync(2999);
  expect(ready).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(ready).toHaveBeenCalled();
});

it('lets the image be drawn at once when the font fails', async () => {
  stubFontLoad(() => Promise.reject(new Error('offline')));

  await expect(loadHeadlineFont()).resolves.toBeUndefined();
});
