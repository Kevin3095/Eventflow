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

/** Foto de un formulario, tal como se envía: {@link Photo} en JSON, o vacío. La base de datos comprueba que se puede usar. */
export function readPhoto(json: string): Pick<Photo, 'id' | 'alt' | 'x' | 'y'> | null | 'invalid' {
  if (!json) return null;
  try {
    const { id, alt, x, y } = JSON.parse(json);
    const inside = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 100;
    if (!/^[0-9a-f-]{36}$/i.test(id) || typeof alt !== 'string' || alt.length > 300 || !inside(x) || !inside(y)) return 'invalid';
    return { id, alt: alt.trim(), x, y };
  } catch {
    return 'invalid';
  }
}
