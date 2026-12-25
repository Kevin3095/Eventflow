// Fotografías: lo que comparten el servidor y el navegador.
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

/** `x` e `y`: punto más importante, en porcentaje. Es la parte que se conserva al recortar. */
export type Photo = { id: string; width: number; height: number; alt: string; x: number; y: number };

const WIDTHS = [480, 960, 1600];
const MAX_WIDTH = 2400;

/** Anchos de las copias de una foto. Nunca mayores que el original. */
export const photoWidths = (width: number) => [...WIDTHS.filter((w) => w < width), Math.min(width, MAX_WIDTH)];

export const photoUrl = (id: string, width: number) => `/fotos/${id}/${width}`;
