import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PlaceEditor } from '@/components/place-editor';
import { requireOrganizer } from '@/lib/auth';
import { listCenters, listSports } from '@/lib/events';
import { listPlaces } from '@/lib/places';
import { placeMarks } from '@/lib/scene';

export const metadata: Metadata = { title: 'Nueva instalación' };

export default async function NewPlacePage({ searchParams }: { searchParams: Promise<{ deporte?: string | string[] }> }) {
  const organizer = await requireOrganizer();
  if (organizer.role !== 'admin' && organizer.role !== 'manager') notFound();
  const { deporte } = await searchParams;
  const [centers, sports, places] = await Promise.all([listCenters(organizer.id), listSports(organizer.id), listPlaces(organizer.id)]);
  const active = sports.filter((s) => s.active);
  return (
    <div className="place-page">
      <div><Link href="/panel/instalaciones">Instalaciones</Link><h1>Nueva instalación</h1></div>
      <PlaceEditor photos={[]} sports={active} sportId={active.find((s) => s.id === deporte)?.id}
        centers={centers.filter((c) => c.mine && c.active).map(({ id, name }) => ({ id, name }))} others={placeMarks(places.filter((p) => p.active), sports)} />
    </div>
  );
}
