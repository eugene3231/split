import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shrinkToJpeg } from './shrinkToJpeg';

const decode = vi.fn<(file: File) => Promise<Pick<ImageBitmap, 'width' | 'height' | 'close'>>>();
const close = vi.fn();
let encodedAt: { width: number; height: number } | null;
let encodedBytes: number;
let middleAlpha: number;

/** Node has no decoder and no canvas, so a photo here is its size on both sides of the shrink. */
class FakeCanvas {
  width: number;
  height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  getContext() {
    return {
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      getImageData: () => ({ data: [0, 0, 0, middleAlpha] }),
    };
  }
  convertToBlob({ type }: ImageEncodeOptions) {
    encodedAt = { width: this.width, height: this.height };
    return Promise.resolve(new Blob([new Uint8Array(encodedBytes)], { type }));
  }
}

const photo = new File([new Uint8Array(5000)], 'IMG_0042.jpg', { type: 'image/jpeg' });

beforeEach(() => {
  encodedAt = null;
  encodedBytes = 100;
  middleAlpha = 255;
  close.mockReset();
  decode.mockReset();
  vi.stubGlobal('createImageBitmap', decode);
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
});

afterEach(() => vi.unstubAllGlobals());

describe('shrinkToJpeg', () => {
  it.each([
    ['24 MP upright', 4284, 5712, { width: 2304, height: 3072 }],
    ['12 MP on its side', 4032, 3024, { width: 3072, height: 2304 }],
    ['long slip', 1440, 8640, { width: 512, height: 3072 }],
  ])('makes a %s photo a JPEG of 3072 px on its long side', async (_, width, height, expected) => {
    decode.mockResolvedValue({ width, height, close });

    const jpeg = await shrinkToJpeg(photo);

    expect(encodedAt).toEqual(expected);
    expect(jpeg?.type).toBe('image/jpeg');
    expect(jpeg?.size).toBe(100);
    expect(close).toHaveBeenCalledOnce();
  });

  it.each([
    ['is small already', 3072, 2304],
    ['is a slip too narrow to lose pixels', 1080, 16000],
  ])('leaves a photo alone when it %s', async (_, width, height) => {
    decode.mockResolvedValue({ width, height, close });

    expect(await shrinkToJpeg(photo)).toBeNull();
    expect(encodedAt).toBeNull();
    expect(close).toHaveBeenCalledOnce();
  });

  it('leaves a photo alone when the browser drew nothing', async () => {
    decode.mockResolvedValue({ width: 4032, height: 3024, close });
    middleAlpha = 0;

    expect(await shrinkToJpeg(photo)).toBeNull();
  });

  it('leaves a photo alone when the JPEG is no smaller', async () => {
    decode.mockResolvedValue({ width: 4032, height: 3024, close });
    encodedBytes = 5000;

    expect(await shrinkToJpeg(photo)).toBeNull();
  });
});
