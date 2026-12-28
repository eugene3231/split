import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const photo = new File([new Uint8Array(5000)], 'IMG_0042.jpg', { type: 'image/jpeg' });
const decoded = { width: 4032, height: 3024, close: vi.fn() };
const answer = vi.fn();

async function sendToWorker() {
  await import('./shrinkPhoto.worker');
  await self.onmessage?.(new MessageEvent('message', { data: photo }));
}

beforeEach(() => {
  vi.stubGlobal('postMessage', answer);
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(() => Promise.resolve(decoded)),
  );
});

afterEach(() => {
  self.onmessage = null;
  answer.mockReset();
  vi.resetModules();
  vi.unstubAllGlobals();
});

/** Every answer but a JPEG means the picked photo is sent, so the worker must always answer. */
describe('the worker answers null', () => {
  it('when the browser has no createImageBitmap', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    await sendToWorker();
    expect(answer).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('when the photo cannot be decoded, or there is no memory for it', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new DOMException('no memory')));
    await sendToWorker();
    expect(answer).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('when the browser has no OffscreenCanvas', async () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    await sendToWorker();
    expect(answer).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('when the canvas gives no context', async () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = () => null;
      },
    );
    await sendToWorker();
    expect(answer).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('when the canvas cannot be encoded', async () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        width = 3072;
        height = 2304;
        getContext = () => ({
          drawImage: vi.fn(),
          fillRect: vi.fn(),
          getImageData: () => ({ data: [0, 0, 0, 255] }),
        });
        convertToBlob = () => Promise.reject(new DOMException('no memory', 'EncodingError'));
      },
    );
    await sendToWorker();
    expect(answer).toHaveBeenCalledExactlyOnceWith(null);
  });
});
