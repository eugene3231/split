import type { Person, SplitResult } from '@shared/types';
import { formatCurrencyFromCents } from '@shared/logic/core/money';
import type { CurrencyCode } from '@shared/constants';

type ShareNavigator = Pick<Navigator, 'share' | 'canShare' | 'clipboard'>;

type ShareSupport = 'native' | 'fallback';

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
    const amount = formatCurrencyFromCents(
      args.split.byPerson[person.id].totalCents,
      args.currency,
    );
    if (!payer) return `${person.name}: ${amount}`;
    return person.id === payer.id
      ? `${person.name}'s own share: ${amount}`
      : `${person.name} pays ${payer.name} ${amount}`;
  });

  return [
    `${args.receiptName} total: ${total}${payer ? `, paid by ${payer.name}` : ''}`,
    '',
    ...lines,
  ].join('\n');
}

export function getShareSupport(navigatorLike: ShareNavigator = navigator): ShareSupport {
  if (typeof navigatorLike.share !== 'function') {
    return 'fallback';
  }
  return 'native';
}

export async function copyShareText(
  text: string,
  navigatorLike: ShareNavigator = navigator,
): Promise<void> {
  if (typeof navigatorLike.clipboard?.writeText !== 'function') {
    throw new Error('Copy is not available on this device.');
  }

  await navigatorLike.clipboard.writeText(text);
}

export async function shareText(
  text: string,
  navigatorLike: ShareNavigator = navigator,
): Promise<ShareSupport> {
  if (typeof navigatorLike.share !== 'function') {
    await copyShareText(text, navigatorLike);
    return 'fallback';
  }

  try {
    await navigatorLike.share({ text });
    return 'native';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    await copyShareText(text, navigatorLike);
    return 'fallback';
  }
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

export function downloadImage(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
