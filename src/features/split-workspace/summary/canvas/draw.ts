import { personColor } from '@shared/utils/personColors';
import { FONT, HEADLINE_FONT, INK, MUTED } from '@features/split-workspace/summary/canvas/theme';

export function ellipsizeText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (context.measureText(text).width <= maxWidth) {
    return text;
  }

  const ellipsis = '...';
  let value = text;
  while (value.length > 0 && context.measureText(`${value}${ellipsis}`).width > maxWidth) {
    value = value.slice(0, -1);
  }

  return `${value}${ellipsis}`;
}

/**
 * Breaks text into lines no wider than maxWidth, at spaces where it can.
 * Anything past maxLines is cut short with an ellipsis on the last line.
 */
export function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  let rest = text.trim();
  while (rest && lines.length < maxLines - 1) {
    if (context.measureText(rest).width <= maxWidth) break;
    const words = rest.split(' ');
    let line = words[0];
    let taken = 1;
    while (
      taken < words.length &&
      context.measureText(`${line} ${words[taken]}`).width <= maxWidth
    ) {
      line = `${line} ${words[taken]}`;
      taken += 1;
    }
    if (context.measureText(line).width > maxWidth) {
      line = ellipsizeText(context, line, maxWidth).slice(0, -3);
      if (!line) break;
      rest = rest.slice(line.length).trim();
    } else {
      rest = words.slice(taken).join(' ');
    }
    lines.push(line);
  }
  if (rest) lines.push(ellipsizeText(context, rest, maxWidth));
  return lines;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode image.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

function formatGeneratedAt(date: Date): string {
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function drawCardShell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  // Like `surface-card` on screen: white with a hairline.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 24);
  ctx.fill();
  ctx.strokeStyle = '#e0e4e9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 23);
  ctx.stroke();
}

const TOOTH_W = 20;
const TOOTH_H = 10;
const SLIP_RADIUS = 10;
const SHADOW_COLOR = 'rgba(27, 33, 48, 0.09)';
const SHADOW_BLUR = 28;
const SHADOW_OFFSET_Y = 10;
/** A canvas shadow is a Gaussian of half its blur, which has faded out by three deviations. */
const SHADOW_REACH = (SHADOW_BLUR / 2) * 3;
/** Further than this from a slip's top and bottom edges, every row of its shadow is the same. */
const SHADOW_END = SHADOW_REACH + SHADOW_OFFSET_Y + Math.max(SLIP_RADIUS, TOOTH_H);

/** Mirrors `slip`: square-cut at the top, torn along the bottom, with the teeth below `h`. */
export function drawSlip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  const shadowDrawn = drawStretchedShadow(ctx, x, y, w, h);
  ctx.save();
  if (!shadowDrawn) {
    ctx.shadowColor = SHADOW_COLOR;
    ctx.shadowBlur = SHADOW_BLUR;
    ctx.shadowOffsetY = SHADOW_OFFSET_Y;
  }
  ctx.fillStyle = color;
  traceSlip(ctx, x, y, w, h);
  ctx.fill();
  ctx.restore();
}

/**
 * Blurring the shadow of a tall slip costs more than drawing the rest of the image. So this blurs
 * one just tall enough for the two ends and a row between them, and stretches that row.
 * Returns false, with nothing drawn, for a slip too short to gain or without a second canvas.
 */
function drawStretchedShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): boolean {
  const ends = SHADOW_END * 2;
  if (h <= ends) return false;
  const short = document.createElement('canvas');
  const shortCtx = short.getContext('2d');
  if (!shortCtx) return false;

  const width = w + ends;
  short.width = width;
  short.height = ends + 1 + ends;
  // The slip itself is off the left edge, so only its shadow lands on the canvas.
  shortCtx.shadowColor = SHADOW_COLOR;
  shortCtx.shadowBlur = SHADOW_BLUR;
  shortCtx.shadowOffsetX = width;
  shortCtx.shadowOffsetY = SHADOW_OFFSET_Y;
  traceSlip(shortCtx, SHADOW_END - width, SHADOW_END, w, ends + 1);
  shortCtx.fill();

  const left = x - SHADOW_END;
  const top = y - SHADOW_END;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(short, 0, 0, width, ends, left, top, width, ends);
  // Between the ends the slip covers all but the two sides.
  for (const side of [0, SHADOW_END + w]) {
    ctx.drawImage(short, side, ends, SHADOW_END, 1, left + side, top + ends, SHADOW_END, h - ends);
  }
  ctx.drawImage(short, 0, ends + 1, width, ends, left, top + h, width, ends);
  ctx.restore();
  // Frees the pixels now. Safari limits what all canvases hold together.
  short.width = 0;
  return true;
}

function traceSlip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const teeth = Math.round(w / TOOTH_W);
  const step = w / teeth;
  const bottom = y + h;

  ctx.beginPath();
  ctx.moveTo(x, bottom);
  ctx.lineTo(x, y + SLIP_RADIUS);
  ctx.arcTo(x, y, x + SLIP_RADIUS, y, SLIP_RADIUS);
  ctx.lineTo(x + w - SLIP_RADIUS, y);
  ctx.arcTo(x + w, y, x + w, y + SLIP_RADIUS, SLIP_RADIUS);
  ctx.lineTo(x + w, bottom);
  for (let tooth = teeth - 1; tooth >= 0; tooth--) {
    ctx.lineTo(x + (tooth + 0.5) * step, bottom + TOOTH_H);
    ctx.lineTo(x + tooth * step, bottom);
  }
  ctx.closePath();
}

const FONT_WAIT_MS = 3000;

/**
 * A canvas draws with whatever is loaded, so the headline font has to be there first. A font that
 * fails, or has not come after three seconds, leaves the image in the phone's own font.
 */
export async function loadHeadlineFont(): Promise<void> {
  await Promise.race([
    document.fonts.load(`700 48px ${HEADLINE_FONT}`).catch(() => []),
    new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
  ]);
}

interface PersonAvatarArgs {
  cx: number;
  cy: number;
  radius: number;
  name: string;
  colorIndex: number;
}

/** Mirrors `PersonAvatar`: person colour fill, white initial. */
export function drawPersonAvatar(ctx: CanvasRenderingContext2D, args: PersonAvatarArgs): void {
  ctx.fillStyle = personColor(args.colorIndex);
  ctx.beginPath();
  ctx.arc(args.cx, args.cy, args.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(args.radius * 0.9)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(args.name.trim().charAt(0).toUpperCase() || '?', args.cx, args.cy);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/** The image's heading, with when it was made underneath. `baseline` is the heading's. */
export function drawTitle(
  ctx: CanvasRenderingContext2D,
  title: string,
  x: number,
  baseline: number,
): void {
  ctx.fillStyle = INK;
  ctx.font = `700 52px ${HEADLINE_FONT}`;
  ctx.fillText(title, x, baseline);

  ctx.fillStyle = MUTED;
  ctx.font = `400 20px ${FONT}`;
  ctx.fillText(`Generated ${formatGeneratedAt(new Date())}`, x, baseline + 36);
}
