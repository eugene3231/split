import type { Person, SplitResult } from '@shared/types';
import { formatCurrencyFromCents } from '@shared/logic/core/money';
import type { CurrencyCode } from '@shared/constants';

type ShareNavigator = Pick<Navigator, 'share' | 'canShare'>;

export function buildSplitShareText(args: {
  people: Person[];
  payer?: Person;
  receiptName: string;
  split: SplitResult;
  currency: CurrencyCode;
}): string {
  const { payer } = args;
  const total = formatCurrencyFromCents(args.split.totals.totalCents, args.currency);
  const lines = args.people.map((person) => {
    const { totalCents } = args.split.byPerson[person.id];
    const amount = formatCurrencyFromCents(totalCents, args.currency);
    if (!payer) return `${person.name}: ${amount}`;
    if (person.id === payer.id) return `${person.name}'s own share: ${amount}`;
    return totalCents > 0
      ? `${person.name} pays ${payer.name} ${amount}`
      : `${person.name} owes nothing`;
  });

  return [
    `${args.receiptName} total: ${total}${payer ? `, paid by ${payer.name}` : ''}`,
    '',
    ...lines,
  ].join('\n');
}

/** Whether this browser can hand a picture to another app, such as a chat. */
export function canShareImages(navigatorLike: ShareNavigator = navigator): boolean {
  if (typeof navigatorLike.share !== 'function' || typeof navigatorLike.canShare !== 'function') {
    return false;
  }
  return navigatorLike.canShare({ files: [new File([], 'split.png', { type: 'image/png' })] });
}

type ShareOutcome = 'done' | 'needs-tap';

/** Closing the share sheet counts as done. */
export async function shareImage(
  file: File,
  navigatorLike: ShareNavigator = navigator,
): Promise<ShareOutcome> {
  try {
    await navigatorLike.share({ files: [file] });
    return 'done';
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    if (error.name === 'AbortError') return 'done';
    // A browser only opens the sheet soon after a tap, and drawing the image can take longer.
    if (error.name === 'NotAllowedError') return 'needs-tap';
    throw error;
  }
}

export async function copyShareText(
  text: string,
  clipboard: Navigator['clipboard'] | undefined = navigator.clipboard,
): Promise<void> {
  if (!clipboard) throw new Error('Copy is not available on this device.');
  await clipboard.writeText(text);
}

export function buildDownloadFilename(prefix: string, label?: string): string {
  const date = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
  const slug = label
    ? `-${label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')}`
    : '';
  return `${prefix}${slug}-${date}.png`;
}

export function downloadImage(file: File): void {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
