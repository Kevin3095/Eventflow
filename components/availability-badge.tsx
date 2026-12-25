import type { Availability } from '@/lib/public-events';

/** A partir de aquí se avisa de que quedan pocas. */
const FEW = 3;

export function AvailabilityBadge({ availability, spots }: { availability: Availability; spots: number }) {
  const label = {
    open: spots === 1 ? 'Queda 1 plaza' : spots <= FEW ? `Quedan ${spots} plazas` : `${spots} plazas libres`,
    soon: 'Próximamente', full: 'Completo', closed: 'Plazo cerrado', past: 'Pasado', cancelled: 'Cancelado',
  }[availability];
  return <span className={`badge ${availability} ${availability === 'open' && spots <= FEW ? 'few' : ''}`}>{label}</span>;
}
