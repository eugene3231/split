import { afterEach, describe, expect, it, vi } from 'vitest';
import { personColor } from '@shared/utils/personColors';
import {
  drawPersonAvatar,
  drawSlip,
  ellipsizeText,
  wrapText,
} from '@features/split-workspace/summary/canvas/draw';

function makeContext(charWidth: number): CanvasRenderingContext2D {
  return {
    measureText: (text: string) => ({ width: text.length * charWidth }),
  } as unknown as CanvasRenderingContext2D;
}

describe('ellipsizeText', () => {
  it('returns text unchanged when it fits within maxWidth', () => {
    const ctx = makeContext(10);
    expect(ellipsizeText(ctx, 'Hello', 100)).toBe('Hello');
  });

  it('truncates and appends ellipsis when text exceeds maxWidth', () => {
    const ctx = makeContext(10);
    expect(ellipsizeText(ctx, 'Hello World', 60)).toBe('Hel...');
  });

  it('returns empty string with ellipsis when even one char overflows', () => {
    const ctx = makeContext(100);
    const result = ellipsizeText(ctx, 'X', 10);
    expect(result).toBe('...');
  });
});

describe('wrapText', () => {
  const ctx = makeContext(10);

  it('keeps text that fits on one line', () => {
    expect(wrapText(ctx, 'Nasi goreng', 200, 2)).toEqual(['Nasi goreng']);
  });

  it('breaks a long name at a space onto a second line', () => {
    expect(wrapText(ctx, 'Grilled Eggplant with Garlic', 160, 2)).toEqual([
      'Grilled Eggplant',
      'with Garlic',
    ]);
  });

  it('cuts the last allowed line short with an ellipsis', () => {
    expect(wrapText(ctx, 'Charcoal Grilled Scallops with Garlic Butter and Lime', 160, 2)).toEqual([
      'Charcoal Grilled',
      'Scallops with...',
    ]);
  });

  it('splits a single word wider than the line', () => {
    const lines = wrapText(ctx, 'Supercalifragilisticexpialidocious', 100, 2);
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => line.length * 10 <= 100)).toBe(true);
  });
});

interface FillCall {
  kind: 'fill' | 'text';
  style: string;
  text?: string;
}

function makeRecordingContext() {
  const calls: FillCall[] = [];
  const ctx = {
    fillStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    beginPath: () => {},
    arc: () => {},
    fill() {
      calls.push({ kind: 'fill', style: ctx.fillStyle });
    },
    fillText(text: string) {
      calls.push({ kind: 'text', style: ctx.fillStyle, text });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe('drawPersonAvatar', () => {
  it('fills the avatar with the same person colour the React avatar uses', () => {
    for (const colorIndex of [0, 3, 9, 12]) {
      const { ctx, calls } = makeRecordingContext();
      drawPersonAvatar(ctx, { cx: 0, cy: 0, radius: 22, name: 'Mei', colorIndex });
      expect(calls[0]).toEqual({ kind: 'fill', style: personColor(colorIndex) });
    }
  });

  it('draws the trimmed, upper-cased initial in white', () => {
    const { ctx, calls } = makeRecordingContext();
    drawPersonAvatar(ctx, { cx: 0, cy: 0, radius: 22, name: '  arjun', colorIndex: 2 });
    expect(calls[1]).toEqual({ kind: 'text', style: '#ffffff', text: 'A' });
  });

  it('falls back to a question mark for a blank name', () => {
    const { ctx, calls } = makeRecordingContext();
    drawPersonAvatar(ctx, { cx: 0, cy: 0, radius: 22, name: '   ', colorIndex: 0 });
    expect(calls[1].text).toBe('?');
  });
});

interface SlipFill {
  left: number;
  right: number;
  /** The slip's square top edge, and the line its teeth hang from. */
  top: number;
  bottom: number;
  tooth: number;
  radius: number;
  blur: number;
  offsetX: number;
  offsetY: number;
}

/** Remembers each slip filled on it, and each strip of another canvas copied onto it. */
class RecordingSlipContext {
  shadowBlur = 0;
  shadowOffsetX = 0;
  shadowOffsetY = 0;
  fills: SlipFill[] = [];
  copies: number[][] = [];
  private xs: number[] = [];
  private ys: number[] = [];
  private radius = 0;
  private saved = { shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0 };

  save() {
    const { shadowBlur, shadowOffsetX, shadowOffsetY } = this;
    this.saved = { shadowBlur, shadowOffsetX, shadowOffsetY };
  }
  restore() {
    Object.assign(this, this.saved);
  }
  beginPath() {
    this.xs = [];
    this.ys = [];
  }
  moveTo(x: number, y: number) {
    this.xs.push(x);
    this.ys.push(y);
  }
  lineTo(x: number, y: number) {
    this.moveTo(x, y);
  }
  arcTo(_x1: number, _y1: number, x: number, y: number, radius: number) {
    this.moveTo(x, y);
    this.radius = radius;
  }
  closePath() {}
  fill() {
    this.fills.push({
      left: Math.min(...this.xs),
      right: Math.max(...this.xs),
      top: Math.min(...this.ys),
      bottom: this.ys[0],
      tooth: Math.max(...this.ys) - this.ys[0],
      radius: this.radius,
      blur: this.shadowBlur,
      offsetX: this.shadowOffsetX,
      offsetY: this.shadowOffsetY,
    });
  }
  drawImage(_source: CanvasImageSource, ...numbers: number[]) {
    this.copies.push(numbers);
  }
}

const SLIP = { x: 48, y: 296, w: 760 };

function drawRecordedSlip(height: number, secondCanvas = true) {
  const image = new RecordingSlipContext();
  const short = new RecordingSlipContext();
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue((secondCanvas ? short : null) as never);
  drawSlip(image as unknown as CanvasRenderingContext2D, SLIP.x, SLIP.y, SLIP.w, height, '#fff');
  return { image, short, canvases: getContext.mock.contexts as HTMLCanvasElement[] };
}

function blurredPixels(height: number): number {
  const { image, short } = drawRecordedSlip(height);
  return [...image.fills, ...short.fills]
    .filter((fill) => fill.blur > 0)
    .reduce((sum, fill) => sum + (fill.right - fill.left) * (fill.bottom - fill.top), 0);
}

describe('drawSlip', () => {
  afterEach(() => vi.restoreAllMocks());

  it('blurs no more for a slip 5,000 tall than for one 300 tall', () => {
    expect(blurredPixels(5000)).toBe(blurredPixels(300));
    expect(blurredPixels(5000)).toBeLessThan(760 * 150);
  });

  it.each([125, 126, 300, 5000])(
    'puts each row of the shadow where a slip %i tall casts it',
    (height) => {
      const { image, short } = drawRecordedSlip(height);
      const [cast] = short.fills;
      const reach = cast.blur * 1.5;
      const slipBottom = SLIP.y + height;

      const middle = image.copies.find(([, , , sourceH]) => sourceH === 1)![1];

      // The pixel columns just outside the slip, where the shadow shows all the way down.
      for (const column of [SLIP.x - 1, SLIP.x + SLIP.w]) {
        const rows: { to: number; from: number }[] = [];
        for (const [, sourceY, , sourceH, x, y, w, h] of image.copies) {
          if (column < x || column >= x + w) continue;
          expect([1, h]).toContain(sourceH);
          for (let row = 0; row < h; row++) {
            rows.push({ to: y + row, from: sourceH === 1 ? sourceY : sourceY + row });
          }
        }
        rows.sort((a, b) => a.to - b.to);
        expect(rows.map((row) => row.to)).toEqual(rows.map((_, index) => rows[0].to + index));
        for (const { to, from } of rows) {
          if (from < middle) expect(to - SLIP.y).toBe(from - cast.top);
          if (from > middle) expect(to - slipBottom).toBe(from - cast.bottom);
        }

        // Nothing of the shadow is cut off above or below the slip.
        expect(rows[0].to).toBeLessThanOrEqual(SLIP.y + cast.offsetY - reach);
        expect(rows[rows.length - 1].to + 1).toBeGreaterThanOrEqual(
          slipBottom + cast.tooth + cast.offsetY + reach,
        );
      }

      // The row that repeats is clear of the rounded top and of the bottom, blur included.
      expect(middle).toBeGreaterThanOrEqual(cast.top + cast.radius + cast.offsetY + reach);
      expect(middle).toBeLessThan(cast.bottom + cast.offsetY - reach);
    },
  );

  it('puts only the shadow on the second canvas, in line with the slip', () => {
    const { image, short, canvases } = drawRecordedSlip(5000);
    const [cast] = short.fills;
    expect(cast.right).toBeLessThanOrEqual(0);
    for (const [sourceX, , , , x] of image.copies) {
      expect(x - sourceX + cast.left + cast.offsetX).toBe(SLIP.x);
    }
    expect(image.fills).toEqual([
      expect.objectContaining({ left: 48, right: 808, top: 296, bottom: 5296, blur: 0 }),
    ]);
    expect(canvases.map((canvas) => canvas.width)).toEqual([0]);
  });

  it.each([
    ['is too short to gain from a second canvas', 100, true],
    ['cannot get a second canvas', 5000, false],
  ])('draws the slip with its shadow in one go when it %s', (_, height, secondCanvas) => {
    const { image } = drawRecordedSlip(height, secondCanvas);
    expect(image.copies).toEqual([]);
    expect(image.fills).toEqual([
      expect.objectContaining({ top: 296, bottom: 296 + height, blur: 28, offsetY: 10 }),
    ]);
  });
});
