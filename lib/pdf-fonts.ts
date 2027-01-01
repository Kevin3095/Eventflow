import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const FONTS = { text: 'barlow-400.ttf', bold: 'barlow-700.ttf', title: 'barlow-condensed-800.ttf' } as const;
export type FontName = keyof typeof FONTS;

/** Las letras de la web, en el formato que admite un PDF. */
export const readFont = (name: FontName): Promise<Uint8Array> => readFile(join(process.cwd(), 'app', 'fonts', FONTS[name]));
