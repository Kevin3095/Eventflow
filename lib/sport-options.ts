// Aspecto de los deportes: catálogo de iconos (components/sport-icon.tsx) y de colores. La base de datos guarda el nombre y el color.
import type { Sport } from './event-options';
import type { Photo } from './photo-options';
import type { Kind } from './place-view';

export const SPORT_ICONS = {
  padel: 'Pádel', futbol: 'Fútbol', voleibol: 'Voleibol', baloncesto: 'Baloncesto', tenis: 'Tenis', badminton: 'Bádminton', pingpong: 'Tenis de mesa',
  correr: 'Correr', senderismo: 'Senderismo', bicicleta: 'Bicicleta', natacion: 'Natación', gimnasio: 'Gimnasio', yoga: 'Yoga', trofeo: 'Trofeo',
} as const;
export type SportIconName = keyof typeof SPORT_ICONS;

/** Claros: los iconos van encima en azul marino, y los marcadores se ven sobre la foto de día y de noche. */
export const SPORT_COLORS = {
  '#4da3ff': 'Azul', '#7be26b': 'Verde', '#ffc56b': 'Arena', '#ff8a5c': 'Naranja', '#c9a2ff': 'Violeta',
  '#ff7fa8': 'Rosa', '#5fd4c4': 'Turquesa', '#ffe45c': 'Amarillo', '#d9b38c': 'Tierra', '#9fb4c8': 'Gris',
} as const;

/** Lo que identifica a un deporte en el mapa. */
export type SportLook = { icon: string; color: string };
export type SportRow = Sport & SportLook & { description: string; placeKind: Kind; photo: Photo | null; events: number };
/** Para una instalación sin deporte. */
export const NO_SPORT: SportLook = { icon: 'lugar', color: '#ffffff' };
