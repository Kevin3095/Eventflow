import type { Metadata } from 'next';
import { SportManager } from '@/components/sport-manager';
import { requireAdmin } from '@/lib/auth';
import { listSports } from '@/lib/events';
import { listPlaces } from '@/lib/places';

export const metadata: Metadata = { title: 'Deportes' };

export default async function SportsPage() {
  const admin = await requireAdmin();
  const [sports, places] = await Promise.all([listSports(admin.id), listPlaces(admin.id)]);
  return <SportManager sports={sports.map((s) => ({ ...s, places: places.filter((p) => p.sportId === s.id).length }))} />;
}
