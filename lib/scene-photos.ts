// Las fotos del complejo: la ligera se ve al momento y la completa la sustituye. De cerca hay otra con más detalle para algunas zonas.
import type { StaticImageData } from 'next/image';
import day from '@/app/images/escena/dia.webp';
import dusk from '@/app/images/escena/tarde.webp';
import night from '@/app/images/escena/noche.webp';
import type { Light } from './daylight';

export type Shots = Record<Light, string>;
/** Una zona de la foto, de 0 a 1, con su versión de cerca. */
export type CloseUp = { left: number; top: number; width: number; height: number; shots: Shots };

// Next da un objeto; la demo, la dirección.
const url = (image: StaticImageData | string) => (typeof image === 'string' ? image : image.src);

export const QUICK: Shots = { dia: url(day), tarde: url(dusk), noche: url(night) };
// Las AVIF van como archivos: Next no sabe leer sus medidas. Solo se piden en el navegador.
export const FULL: Shots = {
  dia: new URL('../app/images/escena/dia.avif', import.meta.url).href,
  tarde: new URL('../app/images/escena/tarde.avif', import.meta.url).href,
  noche: new URL('../app/images/escena/noche.avif', import.meta.url).href,
};
// Dependen de la zona, no del deporte: sirven a cualquier instalación que se coloque ahí.
export const CLOSE_UPS: CloseUp[] = [
  { left: .3, top: .2, width: .36, height: .34, shots: {
    dia: new URL('../app/images/escena/cerca-padel-dia.avif', import.meta.url).href,
    tarde: new URL('../app/images/escena/cerca-padel-tarde.avif', import.meta.url).href,
    noche: new URL('../app/images/escena/cerca-padel-noche.avif', import.meta.url).href,
  } },
  { left: .66, top: .18, width: .34, height: .36, shots: {
    dia: new URL('../app/images/escena/cerca-futbol-dia.avif', import.meta.url).href,
    tarde: new URL('../app/images/escena/cerca-futbol-tarde.avif', import.meta.url).href,
    noche: new URL('../app/images/escena/cerca-futbol-noche.avif', import.meta.url).href,
  } },
  { left: .4, top: .44, width: .58, height: .52, shots: {
    dia: new URL('../app/images/escena/cerca-voley-dia.avif', import.meta.url).href,
    tarde: new URL('../app/images/escena/cerca-voley-tarde.avif', import.meta.url).href,
    noche: new URL('../app/images/escena/cerca-voley-noche.avif', import.meta.url).href,
  } },
];
