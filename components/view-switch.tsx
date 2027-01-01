import Link from 'next/link';
import { finderUrl, mapUrl, NO_FILTERS } from '@/lib/finder';

/** Mapa o lista. Conserva el centro elegido. */
export function ViewSwitch({ view, center }: { view: 'map' | 'list'; center: string }) {
  return (
    <nav className="view-switch" aria-label="Vista">
      <Link href={mapUrl({ center })} prefetch={false} aria-current={view === 'map' ? 'page' : undefined}>Mapa</Link>
      <Link href={finderUrl({ ...NO_FILTERS, center })} prefetch={false} aria-current={view === 'list' ? 'page' : undefined}>Lista</Link>
    </nav>
  );
}
