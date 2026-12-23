/** Barra de plazas ocupadas. Es un refuerzo visual: el dato siempre va escrito al lado. */
export function Occupancy({ taken, capacity }: { taken: number; capacity: number }) {
  return (
    <span className={`meter ${taken >= capacity ? 'full' : ''}`} aria-hidden="true">
      <span style={{ width: `${Math.min(100, (taken / capacity) * 100)}%` }} />
    </span>
  );
}
