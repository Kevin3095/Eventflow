import { fileBytes } from './node-fs.js';

export * from '../../../lib/photo-options.ts';

const urls = new Map();
/** En la aplicación lo sirve /fotos/[id]/[ancho]. Aquí el archivo ya está en el navegador. */
export function photoUrl(id, width) {
  const path = `/fotos/${id}/${width}.webp`;
  if (!urls.has(path)) {
    const bytes = fileBytes(path);
    if (!bytes) return 'data:,';
    urls.set(path, URL.createObjectURL(new Blob([bytes], { type: 'image/webp' })));
  }
  return urls.get(path);
}
