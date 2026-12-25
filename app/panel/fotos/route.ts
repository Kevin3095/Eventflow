import { getOrganizer } from '@/lib/auth';
import { MAX_PHOTO_BYTES } from '@/lib/photo-options';
import { deleteUnusedPhotos, savePhoto } from '@/lib/photos';
import { allowAttempt } from '@/lib/rate-limit';

const fail = (status: number, error: string) => Response.json({ error }, { status });

// Es una ruta y no una acción de servidor porque estas admiten 1 MB como máximo.
export async function POST(request: Request) {
  // Las acciones comprueban solas que la petición sale de esta web; aquí hay que hacerlo.
  const origin = request.headers.get('origin');
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get('host')) return fail(403, 'Petición no válida.');
  const organizer = await getOrganizer();
  if (!organizer || organizer.role === 'collaborator') return fail(403, 'No tienes permiso para subir fotos. Vuelve a entrar.');
  if (!await allowAttempt(`foto:${organizer.id}`, 40)) return fail(429, 'Has subido muchas fotos seguidas. Espera unos minutos.');

  const tooBig = 'La foto pesa más de 10 MB. Elige otra o redúcela.';
  // El archivo se envía tal cual, sin formulario. Se corta en cuanto pasa del límite, sin leer el resto.
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (Number(request.headers.get('content-length')) > MAX_PHOTO_BYTES) return fail(413, tooBig);
  if (request.body) {
    for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_PHOTO_BYTES) return fail(413, tooBig);
      chunks.push(chunk);
    }
  }
  try {
    const photo = await savePhoto(organizer.id, Buffer.concat(chunks));
    if (!photo) return fail(415, 'No se puede abrir este archivo. Usa una foto JPG, PNG o WebP.');
    if (photo === 'full') return fail(507, 'No queda espacio para más fotos. Avisa a la administración.');
    await deleteUnusedPhotos(organizer.id).catch((error) => console.error('Error al borrar fotos sin usar:', error.message));
    return Response.json(photo, { status: 201 });
  } catch (error) {
    console.error('Error al guardar una foto:', (error as Error).message);
    return fail(500, 'No se ha podido guardar la foto. Inténtalo de nuevo.');
  }
}
