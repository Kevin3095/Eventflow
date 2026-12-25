import type { Availability } from '@/lib/public-events';

export function AvailabilityBadge({ availability, spots }: { availability: Availability; spots: number }) {
  const label = {
    open: spots === 1 ? '1 plaza libre' : `${spots} plazas libres`,
    soon: 'Próximamente', full: 'Completo', closed: 'Plazo cerrado', past: 'Pasado', cancelled: 'Cancelado',
  }[availability];
  return <span className={`badge ${availability}`}>{label}</span>;
}
