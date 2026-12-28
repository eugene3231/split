import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Blob, Buffer as TextBuffer, Face, Font, shape } from 'harfbuzzjs';
import { expect, it } from 'vitest';
import { decompress } from 'woff2-encoder';
import { CURRENCY_CHARACTERS, subsetCurrencyFont } from './currencyFont.ts';

const characters = [...CURRENCY_CHARACTERS];

async function charactersIn(woff2) {
  const font = new Font(new Face(new Blob(await decompress(woff2))));
  const missingGlyph = 0;

  return characters.filter((character) => {
    const buffer = new TextBuffer();
    buffer.addText(character);
    buffer.guessSegmentProperties();
    shape(font, buffer);
    return buffer.getGlyphInfos()[0].codepoint !== missingGlyph;
  });
}

const installed = (name) =>
  readFile(fileURLToPath(import.meta.resolve(`@fontsource-variable/inter/files/${name}`)));

it('has every currency symbol in a small font', async () => {
  const small = [
    ...(await charactersIn(await installed('inter-latin-wght-normal.woff2'))),
    ...(await charactersIn(await subsetCurrencyFont())),
  ];

  // No Inter file has the baht sign, so a phone draws its own.
  expect(characters.filter((character) => !small.includes(character))).toEqual(['฿']);
});

it('is used for exactly the symbols it holds, before the full file', async () => {
  const css = await readFile(new URL('../src/index.css', import.meta.url), 'utf8');
  const interFaces = css
    .split('@font-face')
    .filter((block) => block.includes("font-family: 'Inter'"));
  // Of two fonts that cover a character, the browser takes the later one.
  const face = interFaces.at(-1);
  const range = /unicode-range:([^;]+)/.exec(face)[1].split(',');

  expect(face).toContain("url('@currency-font/inter-currency.woff2?no-inline')");
  expect(range.map((code) => String.fromCodePoint(parseInt(code.trim().slice(2), 16)))).toEqual(
    (await charactersIn(await subsetCurrencyFont())).sort(),
  );
});

it('stays a small download', async () => {
  // The full latin-ext file is 85,164 bytes.
  expect((await subsetCurrencyFont()).length).toBeLessThan(4_000);
});
