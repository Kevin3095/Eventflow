// Archivos que se descargan desde el panel.
import { plain } from './event-options';

export const fileSlug = (name: string) => plain(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'evento';

const TYPES = {
  pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8',
} as const;

/** `name` va sin tildes ni espacios y termina en la extensión. */
export const fileResponse = (content: Uint8Array | string, name: string) => new Response(content as BodyInit, {
  headers: {
    'Content-Type': TYPES[name.split('.').at(-1) as keyof typeof TYPES],
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  },
});
export const notFoundResponse = (text: string) => new Response(text, { status: 404, headers: { 'Cache-Control': 'no-store' } });
