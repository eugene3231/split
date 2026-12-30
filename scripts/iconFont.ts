import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Blob, Buffer as TextBuffer, Face, Font, Variation, shape } from 'harfbuzzjs';
import type { Plugin } from 'vite';
import { compress, decompress } from 'woff2-encoder';

const fullFont = import.meta
  .resolve('@fontsource-variable/material-symbols-outlined/files/material-symbols-outlined-latin-fill-normal.woff2');
const subsetterWasm = import.meta.resolve('harfbuzzjs/dist/harfbuzz-subset.wasm');

/** The app draws every icon at the font's regular weight, so the subset has no other. */
const WEIGHT = 400;

/** Lets CSS reach a font with only the named icons as `@icon-font/material-symbols-outlined.woff2`. */
export function iconFont(names: readonly string[]): Plugin {
  return builtFont('icon-font', 'material-symbols-outlined.woff2', () => subsetIconFont(names));
}

/** Writes a font at startup, and lets CSS reach it as `@<name>/<fileName>`. */
export function builtFont(name: string, fileName: string, make: () => Promise<Uint8Array>): Plugin {
  return {
    name,
    apply: (_, { mode }) => mode !== 'test',
    async config() {
      const dir = path.resolve(import.meta.dirname, '../node_modules/.cache', name);
      const file = path.join(dir, fileName);
      const partial = `${file}.${process.pid}`;

      await mkdir(dir, { recursive: true });
      await writeFile(partial, await make());
      // A dev server and a build can run at once, and neither may read a half-written font.
      await rename(partial, file);

      return { resolve: { alias: { [`@${name}`]: dir } } };
    },
  };
}

export async function subsetIconFont(names: readonly string[]): Promise<Uint8Array> {
  const font = await decompress(await readFile(fileURLToPath(fullFont)));
  return compress(
    await subset(font, new Set(names.join('')), {
      glyphs: iconGlyphs(font, names),
      weight: WEIGHT,
    }),
  );
}

/** An icon is a ligature of its name. Many have a second glyph, which the font swaps in when filled. */
function iconGlyphs(fontData: Uint8Array, names: readonly string[]): Set<number> {
  const font = new Font(new Face(new Blob(fontData)));

  return new Set(
    [0, 1].flatMap((fill) => {
      font.setVariations([new Variation('FILL', fill), new Variation('wght', WEIGHT)]);
      return names.map((name) => {
        const text = new TextBuffer();
        text.addText(name);
        text.guessSegmentProperties();
        shape(font, text);
        const glyphs = text.getGlyphInfos();
        if (glyphs.length !== 1) throw new Error(`Material Symbols has no icon named "${name}".`);
        return glyphs[0].codepoint;
      });
    }),
  );
}

interface Subsetter {
  memory: WebAssembly.Memory;
  _initialize(): void;
  malloc(size: number): number;
  hb_blob_create(data: number, length: number, mode: number, user: number, free: number): number;
  hb_blob_get_data(blob: number, length: number): number;
  hb_blob_get_length(blob: number): number;
  hb_face_create(blob: number, index: number): number;
  hb_face_reference_blob(face: number): number;
  hb_set_add(set: number, value: number): void;
  hb_subset_input_create_or_fail(): number;
  hb_subset_input_glyph_set(input: number): number;
  hb_subset_input_unicode_set(input: number): number;
  hb_subset_input_set_flags(input: number, flags: number): void;
  hb_subset_input_pin_axis_location(
    input: number,
    face: number,
    axis: number,
    value: number,
  ): number;
  hb_subset_or_fail(face: number, input: number): number;
}

const HB_MEMORY_MODE_READONLY = 1;
// Otherwise every icon that can be spelled with the kept letters is kept too, which is most of them.
const HB_SUBSET_FLAGS_NO_LAYOUT_CLOSURE = 0x200;
const WGHT_TAG = 0x77676874;

/** harfbuzzjs ships the subsetter only as WebAssembly. Its memory goes when the instance does. */
export async function subset(
  fontData: Uint8Array,
  characters: Set<string>,
  { glyphs = new Set<number>(), weight }: { glyphs?: Set<number>; weight?: number } = {},
): Promise<Uint8Array> {
  const { instance } = await WebAssembly.instantiate(await readFile(fileURLToPath(subsetterWasm)));
  const hb = instance.exports as unknown as Subsetter;
  hb._initialize();

  const data = hb.malloc(fontData.length);
  new Uint8Array(hb.memory.buffer).set(fontData, data);
  const face = hb.hb_face_create(
    hb.hb_blob_create(data, fontData.length, HB_MEMORY_MODE_READONLY, 0, 0),
    0,
  );

  const input = hb.hb_subset_input_create_or_fail();
  hb.hb_subset_input_set_flags(input, HB_SUBSET_FLAGS_NO_LAYOUT_CLOSURE);
  if (weight) hb.hb_subset_input_pin_axis_location(input, face, WGHT_TAG, weight);
  const unicodeSet = hb.hb_subset_input_unicode_set(input);
  for (const character of characters) hb.hb_set_add(unicodeSet, character.charCodeAt(0));
  const glyphSet = hb.hb_subset_input_glyph_set(input);
  for (const glyph of glyphs) hb.hb_set_add(glyphSet, glyph);

  const result = hb.hb_subset_or_fail(face, input);
  if (!result) throw new Error('HarfBuzz could not subset the font.');

  const blob = hb.hb_face_reference_blob(result);
  return new Uint8Array(
    hb.memory.buffer,
    hb.hb_blob_get_data(blob, 0),
    hb.hb_blob_get_length(blob),
  ).slice();
}
