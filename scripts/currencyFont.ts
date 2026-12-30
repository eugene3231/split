import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { compress, decompress } from 'woff2-encoder';
import { CURRENCY_CODES, currencyInfo } from '../src/shared/constants.ts';
import { builtFont, subset } from './iconFont.ts';

const interLatinExt = import.meta
  .resolve('@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2');

/** The characters of every currency symbol, less plain letters and `$`. */
export const CURRENCY_CHARACTERS = new Set(
  CURRENCY_CODES.flatMap((code) => currencyInfo(code).symbol.match(/\P{ASCII}/gu) ?? []),
);

/**
 * The currency picker lists every symbol, and Inter keeps a few of them only in its 85 kB latin-ext
 * file. CSS reaches a font with just those as `@currency-font/inter-currency.woff2`.
 */
export function currencyFont(): Plugin {
  return builtFont('currency-font', 'inter-currency.woff2', subsetCurrencyFont);
}

export async function subsetCurrencyFont(): Promise<Uint8Array> {
  const font = await decompress(await readFile(fileURLToPath(interLatinExt)));
  return compress(await subset(font, CURRENCY_CHARACTERS));
}
