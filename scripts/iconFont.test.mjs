import { readFile } from 'node:fs/promises';
import { Blob, Buffer as TextBuffer, Face, Font, Variation, shape } from 'harfbuzzjs';
import { expect, it } from 'vitest';
import { decompress } from 'woff2-encoder';
import { ICON_NAMES } from '../src/features/split-workspace/components/shared/iconNames.ts';
import { subsetIconFont } from './iconFont.ts';

const FILLS = [0, 1];

async function open(woff2) {
  const face = new Face(new Blob(await decompress(woff2)));
  const font = new Font(face);

  return {
    glyphCount: Buffer.from(face.referenceTable('maxp')).readUInt16BE(4),
    glyphsFor(text, fill) {
      font.setVariations([new Variation('FILL', fill)]);
      const buffer = new TextBuffer();
      buffer.addText(text);
      buffer.guessSegmentProperties();
      shape(font, buffer);
      return buffer.getGlyphInfos().map((glyph) => glyph.codepoint);
    },
  };
}

it('draws every listed icon, outlined and filled, and holds no other', async () => {
  const font = await open(await subsetIconFont(ICON_NAMES));
  const drawn = ICON_NAMES.flatMap((name) => FILLS.map((fill) => font.glyphsFor(name, fill)));

  expect(drawn.filter((glyphs) => glyphs.length !== 1)).toEqual([]);

  const letters = new Set(ICON_NAMES.join(''));
  const missingGlyph = 1;
  expect(font.glyphCount).toBe(new Set(drawn.flat()).size + letters.size + missingGlyph);
});

it('keeps the separate shape an icon has when filled', async () => {
  const font = await open(await subsetIconFont(['star']));

  expect(font.glyphsFor('star', 1)).not.toEqual(font.glyphsFor('star', 0));
});

it('stays a small download', async () => {
  // The full font is 1,147,036 bytes.
  expect((await subsetIconFont(ICON_NAMES)).length).toBeLessThan(20_000);
});

it('is the icon font the app loads', async () => {
  const css = await readFile(new URL('../src/index.css', import.meta.url), 'utf8');
  const iconFace = css
    .split('@font-face')
    .find((block) => block.includes("font-family: 'Material Symbols Outlined'"));

  expect(iconFace).toContain("url('@icon-font/material-symbols-outlined.woff2')");
});

it('refuses a name the font has no icon for', async () => {
  await expect(subsetIconFont(['add', 'not_an_icon'])).rejects.toThrow('not_an_icon');
});
