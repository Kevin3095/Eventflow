// Fotografías de los eventos. Por cada una se guarda el original intacto, privado, y copias WebP de varios
// tamaños, sin ubicación ni otros datos de la cámara, que son las únicas que se muestran.
import { randomUUID } from 'node:crypto';
import sharp, { type Sharp } from 'sharp';
import { asAnon, asUser, getPool } from './db';
import { photoWidths, type Photo } from './photo-options';
import { storage, storageLimit } from './storage';

const FORMATS = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
/** Evita que un archivo pequeño que se descomprime en una imagen gigantesca agote la memoria. */
const MAX_PIXELS = 120_000_000;

/** Guarda la foto y sus copias. Devuelve null si el archivo no es una imagen admitida, o `full` si no cabe. */
export async function savePhoto(userId: string, original: Buffer): Promise<{ id: string; width: number; height: number } | 'full' | null> {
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

  // sharp no copia los metadatos y convierte los colores a sRGB, que es lo que esperan los navegadores.
  const upright = image.autoOrient();
  const copies = await Promise.all(photoWidths(width).map(async (w) => ({
    name: `${w}.webp`, type: 'image/webp', data: await upright.clone().resize({ width: w }).webp({ quality: 82, smartSubsample: true }).toBuffer(),
  }))).catch(() => null);
  if (!copies) return null; // La cabecera era correcta, pero el resto del archivo está dañado.
  const files = [...copies, { name: `original.${format}`, type: FORMATS[format], data: original }];
  const bytes = files.reduce((sum, file) => sum + file.data.length, 0);
  const limit = storageLimit();
  if (limit !== null && await usedBytes() + bytes > limit) return 'full';

  const id = randomUUID();
  try {
    // allSettled: para poder borrarlo todo si algo falla, deben haber terminado todas.
    const saved = await Promise.allSettled(files.map((file) => storage().write(id, file.name, file.data, file.type)));
    const failed = saved.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
    await asUser(userId, (c) => c.query('insert into public.photos (id, width, height, bytes) values ($1, $2, $3, $4)', [id, width, height, bytes]));
  } catch (error) {
    await storage().remove(id).catch(() => {});
    throw error;
  }
  return { id, width, height };
}

/** Espacio que ocupan todas las fotos. */
const usedBytes = async () => Number((await getPool().query('select private.photo_bytes() as total')).rows[0].total);

/** Borra las fotos que se subieron hace más de un día y no usa ningún evento, deporte ni instalación. */
export async function deleteUnusedPhotos(userId: string) {
  const { rows } = await asUser(userId, (c) => c.query('select id from public.delete_unused_photos() as id'));
  await Promise.all(rows.map(({ id }) => storage().remove(id)));
}

export const isPublicPhoto = (id: string): Promise<boolean> => asAnon(async (c) =>
  (await c.query('select public.is_public_photo($1) as ok', [id])).rows[0].ok);

/** La ve quien la subió y quien ve algún evento, deporte o instalación que la usa. */
export const canSeePhoto = (userId: string, id: string): Promise<boolean> => asUser(userId, async (c) =>
  (await c.query('select 1 from public.photos where id = $1', [id])).rows.length > 0);

/** El original conserva los datos de la cámara: solo para quien la subió o puede editar donde se usa. */
export const canSeeOriginal = (userId: string, id: string): Promise<boolean> => asUser(userId, async (c) => (await c.query(
  `select 1 from public.photos p where p.id = $1 and (p.created_by = $2
     or exists (select 1 from public.events e where e.photo_id = p.id and private.can_manage_event(e.id))
     or private.my_role() = 'admin' and exists (select 1 from public.sports s where s.photo_id = p.id)
     or private.my_role() in ('admin', 'manager') and exists (select 1 from public.place_photos f where f.photo_id = p.id))`, [id, userId])).rows.length > 0);

export const readCopy = (id: string, width: string) =>
  storage().read(id, `${width}.webp`).catch(() => null);

export async function readOriginal(id: string): Promise<{ data: Buffer; name: string; type: string } | null> {
  const name = (await storage().names(id)).find((f) => f.startsWith('original.'));
  if (!name) return null;
  const format = name.slice('original.'.length) as keyof typeof FORMATS;
  const data = await storage().read(id, name);
  return data && { data, name: `foto.${format}`, type: FORMATS[format] };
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
