import { Bike, Dumbbell, Flower2, Footprints, MapPin, Trophy, Volleyball, WavesLadder, type LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { CATEGORY_ICONS, Icon } from '@/components/icon';
import type { Category } from '@/lib/event-options';
import type { SportLook } from '@/lib/sport-options';

const LUCIDE: Record<string, LucideIcon> = {
  voleibol: Volleyball, senderismo: Footprints, bicicleta: Bike, natacion: WavesLadder, gimnasio: Dumbbell, yoga: Flower2, trofeo: Trophy, lugar: MapPin,
};
// Los que no trae Lucide, con el mismo trazo.
const OWN: Record<string, ReactNode> = {
  padel: <><ellipse cx="14.5" cy="9.5" rx="7.2" ry="6.4" transform="rotate(-45 14.5 9.5)" /><path d="m9.5 14.5-6 6M14.5 7h.01M12 9.5h.01M17 9.5h.01M14.5 12h.01" /></>,
  futbol: <><circle cx="12" cy="12" r="10" /><path d="m12 7.5 4.3 3.1-1.6 5.1H9.3l-1.6-5.1ZM12 7.5V2.2M16.3 10.6l5.2-1.6M14.7 15.7l3 4.4M9.3 15.7l-3 4.4M7.7 10.6 2.5 9" /></>,
  baloncesto: <><circle cx="12" cy="12" r="10" /><path d="M12 2v20M2 12h20M5 5c3.5 3.5 3.5 10.5 0 14M19 5c-3.5 3.5-3.5 10.5 0 14" /></>,
  tenis: <><circle cx="12" cy="12" r="10" /><path d="M5 5c4.5 3.5 4.5 10.5 0 14M19 5c-4.5 3.5-4.5 10.5 0 14" /></>,
  badminton: <><path d="M8.3 20.5a3.7 3.7 0 0 1-4.8-4.8L5 14l5 5Z" /><path d="M5 14 9 3l4 2.5L15.5 4 20 8.5 18.5 11l2.5 4-11 4M7.5 16.5 15.5 4M7.5 16.5 20 8.5" /></>,
  pingpong: <><path d="M14.8 15.8 20.5 21.5" /><path d="M16.5 14.5a7.7 7.7 0 1 0-4.2 3.1L16.5 14.5Z" /><circle cx="20" cy="5" r="1.7" /></>,
  correr: <><circle cx="15" cy="4" r="1.8" /><path d="m6 10 4-3 4 2.5 2 3h3M12 9l-2.5 5 4 3-1 5M9 15l-2 3H3" /></>,
};

export function SportIcon({ icon }: { icon: string }) {
  if (Object.hasOwn(OWN, icon)) {
    return <svg className="icon" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{OWN[icon]}</svg>;
  }
  const Found = LUCIDE[icon] ?? Trophy;
  return <Found className="icon" aria-hidden="true" />;
}

/** El icono sobre el color del deporte. Solo acompaña al nombre. */
export const SportBadge = ({ look }: { look: SportLook }) =>
  <span className="sport-badge" aria-hidden="true" style={{ '--sport': look.color } as CSSProperties}><SportIcon icon={look.icon} /></span>;

/** El deporte de una actividad o, si no tiene, su categoría. */
export const EventMark = ({ look, category }: { look: SportLook | null; category: Category }) => (look ? <SportBadge look={look} />
  : <span className="sport-badge plain" aria-hidden="true"><Icon name={CATEGORY_ICONS[category]} /></span>);
