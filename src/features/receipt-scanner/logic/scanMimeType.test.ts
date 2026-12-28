import { describe, expect, it } from 'vitest';
import { scanMimeType } from './scanMimeType';

describe('scanMimeType', () => {
  it.each([
    ['the type the browser gave', 'photo.heic', 'image/png', 'image/png'],
    ['the extension when there is no type', 'IMG_0042.HEIC', '', 'image/heic'],
    ['JPEG when the name says nothing', 'receipt', '', 'image/jpeg'],
  ])('uses %s', (_, name, type, expected) => {
    expect(scanMimeType(new File(['x'], name, { type }))).toBe(expected);
  });
});
