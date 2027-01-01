// Códigos QR. Se generan aquí mismo: ninguna dirección se envía a otro servicio.
import { encode } from 'uqr';

/** Cuadros del código, con el margen blanco que necesitan los lectores. */
export const qrCells = (text: string): boolean[][] => encode(text, { ecc: 'M', border: 4 }).data;

/** Un trazo de SVG con todos los cuadros oscuros, de una unidad cada uno. */
export const qrPath = (cells: boolean[][]) =>
  cells.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');

/** Lo que lleva el QR de una persona. No contiene datos suyos ni su enlace privado. */
export const entryUrl = (site: string, code: string) => `${site}/e/${code}`;

export const isEntryCode = (code: string) => /^[0-9a-f]{32}$/.test(code);
/** El código de entrada que hay en un QR leído, o null si es de otra cosa. */
export const readEntryCode = (text: string): string | null => text.trim().match(/\/e\/([0-9a-f]{32})\/?$/)?.[1] ?? null;
