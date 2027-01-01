// La foto del complejo. Las posiciones van de 0 a 1 desde su esquina superior izquierda, así que no dependen del tamaño con que se vea.
import type { Place } from './place-view';
import { NO_SPORT, type SportLook } from './sport-options';
export const SCENE_RATIO = 1582 / 988;
/** Alto de lo que enfoca la cámara, respecto a su ancho. */
const FRAME_RATIO = .88;
export const FRAME = { min: .15, max: .7, start: .3 };

/** Marcador de una instalación, y centro y ancho de lo que enfoca la cámara al visitarla. */
export type Position = { x: number; y: number; frameX: number; frameY: number; frameSize: number };

/** El encuadre como parte de la foto, sin salirse de ella. */
export function frameBox({ frameX, frameY, frameSize }: Position) {
  const width = Math.min(frameSize, 1), height = Math.min(frameSize * FRAME_RATIO, 1);
  const inside = (center: number, size: number) => Math.min(Math.max(center - size / 2, 0), 1 - size);
  return { left: inside(frameX, width), top: inside(frameY, height), width, height };
}
export const FRAME_ASPECT = SCENE_RATIO / FRAME_RATIO;

/** Marcadores de las instalaciones colocadas. */
export const placeMarks = (places: Pick<Place, 'id' | 'name' | 'sportId' | 'position'>[], sports: (SportLook & { id: string })[]) => places.flatMap((p) => {
  if (!p.position) return [];
  const { icon, color } = sports.find((s) => s.id === p.sportId) ?? NO_SPORT;
  return [{ id: p.id, name: p.name, icon, color, x: p.position.x, y: p.position.y }];
});
