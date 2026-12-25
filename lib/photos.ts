// Fotografías de los eventos. Por cada una se guarda el original intacto, privado, y copias WebP de varios
// tamaños, sin ubicación ni otros datos de la cámara, que son las únicas que se muestran.
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { asAnon, asUser } from './db';
import { photoWidths, type Photo } from './photo-options';

const FORMATS = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
/** Evita que un archivo pequeño que se descomprime en una imagen gigantesca agote la memoria. */
const MAX_PIXELS = 120_000_000;

const folder = (id = '') => resolve(/* turbopackIgnore: true */ process.env.PHOTOS_DIR ?? '.local/fotos', id);

/** Guarda la foto y sus copias. Devuelve null si el archivo no es una imagen admitida. */
export async function savePhoto(userId: string, original: Buffer): Promise<{ id: string; width: number; height: number } | null> {
  let image: Sharp, format: keyof typeof FORMATS, width: number, height: number;
  try {
    image = sharp(original, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
    // Se mira el contenido, no el nombre. Las medidas son las de la foto ya enderezada.
    const info = await image.metadata();
    if (!info.format || !Object.hasOwn(FORMATS, info.format)) return null;
    format = info.format as keyof typeof FORMATS;
    ({ width, height } = info.autoOrient);
  } catch {
    return null;
  }

  const id = randomUUID();
  const dir = folder(id);
  await mkdir(dir, { recursive: true });
  try {
    const upright = image.autoOrient();
    // sharp no copia los metadatos y convierte los colores a sRGB, que es lo que esperan los navegadores.
    // allSettled: para poder borrar la carpeta, todas las copias deben haber terminado.
    const copies = await Promise.allSettled(photoWidths(width).map((w) => upright.clone().resize({ width: w })
      .webp({ quality: 82, smartSubsample: true }).toFile(join(dir, `${w}.webp`))));
    if (copies.some((copy) => copy.status === 'rejected')) {
      await rm(dir, { recursive: true, force: true, maxRetries: 5 });
      return null; // La cabecera era correcta, pero el resto del archivo está dañado.
    }
    await writeFile(join(dir, `original.${format}`), original);
    await asUser(userId, (c) => c.query('insert into public.photos (id, width, height) values ($1, $2, $3)', [id, width, height]));
  } catch (error) {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    throw error;
  }
  return { id, width, height };
}

/** Borra las fotos que se subieron hace más de un día y no usa ningún evento. */
export async function deleteUnusedPhotos(userId: string) {
  const { rows } = await asUser(userId, (c) => c.query('select id from public.delete_unused_photos() as id'));
  await Promise.all(rows.map(({ id }) => rm(folder(id), { recursive: true, force: true, maxRetries: 5 })));
}

export const isPublicPhoto = (id: string): Promise<boolean> => asAnon(async (c) =>
  (await c.query('select public.is_public_photo($1) as ok', [id])).rows[0].ok);

/** La ve quien la subió y quien ve algún evento que la usa. */
export const canSeePhoto = (userId: string, id: string): Promise<boolean> => asUser(userId, async (c) =>
  (await c.query('select 1 from public.photos where id = $1', [id])).rows.length > 0);

/** El original conserva los datos de la cámara: solo para quien la subió o puede editar un evento que la usa. */
export const canSeeOriginal = (userId: string, id: string): Promise<boolean> => asUser(userId, async (c) => (await c.query(
  `select 1 from public.photos p where p.id = $1 and (p.created_by = $2
     or exists (select 1 from public.events e where e.photo_id = p.id and private.can_manage_event(e.id)))`, [id, userId])).rows.length > 0);

export const readCopy = (id: string, width: string) =>
  readFile(join(/* turbopackIgnore: true */ folder(id), `${width}.webp`)).catch(() => null);

export async function readOriginal(id: string): Promise<{ data: Buffer; name: string; type: string } | null> {
  const name = (await readdir(folder(id)).catch(() => [])).find((f) => f.startsWith('original.'));
  if (!name) return null;
  const format = name.slice('original.'.length) as keyof typeof FORMATS;
  return { data: await readFile(join(/* turbopackIgnore: true */ folder(id), name)), name: `foto.${format}`, type: FORMATS[format] };
}

/** Medidas que piden WhatsApp y las redes sociales. */
export const SHARE_SIZE = { width: 1200, height: 630 };

/** Recorte JPEG alrededor del punto más importante. Sale de una copia, que ya no lleva datos de la cámara. */
export async function readShareImage(photo: Photo): Promise<Buffer | null> {
  const widths = photoWidths(photo.width);
  const width = widths.find((w) => w >= SHARE_SIZE.width) ?? widths.at(-1)!;
  const copy = await readCopy(photo.id, String(width));
  if (!copy) return null;
  const scale = Math.max(SHARE_SIZE.width / photo.width, SHARE_SIZE.height / photo.height);
  const scaled = { width: Math.max(SHARE_SIZE.width, Math.round(photo.width * scale)), height: Math.max(SHARE_SIZE.height, Math.round(photo.height * scale)) };
  return sharp(copy).resize({ ...scaled, fit: 'fill' }).extract({
    ...SHARE_SIZE,
    left: Math.round((scaled.width - SHARE_SIZE.width) * photo.x / 100),
    top: Math.round((scaled.height - SHARE_SIZE.height) * photo.y / 100),
  }).jpeg({ quality: 82 }).toBuffer();
}
