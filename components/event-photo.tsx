import { photoUrl, photoWidths, type Photo } from '@/lib/photo-options';

/** Foto de un evento, recortada alrededor de su punto más importante. El navegador descarga solo el tamaño que necesita. */
export function EventPhoto({ photo, sizes, priority = false }: { photo: Photo; sizes: string; priority?: boolean }) {
  const widths = photoWidths(photo.width);
  return (
    // Las copias ya están optimizadas: next/image las volvería a comprimir.
    // eslint-disable-next-line @next/next/no-img-element
    <img className="photo" alt={photo.alt} width={photo.width} height={photo.height} sizes={sizes}
      srcSet={widths.map((w) => `${photoUrl(photo.id, w)} ${w}w`).join(', ')} src={photoUrl(photo.id, widths[0])}
      style={{ objectPosition: `${photo.x}% ${photo.y}%` }} decoding="async"
      loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} />
  );
}
