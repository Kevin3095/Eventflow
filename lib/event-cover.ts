// La foto de la cabecera de una actividad: la suya o, si no tiene, el trozo del complejo donde se hace, con la luz de esa hora.
import { lightAt, type Light } from './daylight';
import type { EventDetail } from './events';
import type { Photo } from './photo-options';
import type { Position } from './scene';
import type { SportLook } from './sport-options';
import type { Category } from './event-options';

export type Cover = { category: Category; look: SportLook | null; photo: Photo | null; frame: Position | null; light: Light };
export const coverOf = (e: EventDetail): Cover => ({
  category: e.category as Category, look: e.look, frame: e.frame, light: lightAt(e.start),
  photo: e.photoId ? { id: e.photoId, width: e.photoWidth!, height: e.photoHeight!, alt: '', x: Number(e.photoX), y: Number(e.photoY) } : null,
});
