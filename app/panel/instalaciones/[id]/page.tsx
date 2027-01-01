import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PlaceEditor } from '@/components/place-editor';
import { requireOrganizer } from '@/lib/auth';
import { listCenters, listSports } from '@/lib/events';
import { listPlacePhotos, listPlaceRows } from '@/lib/places';
import { placeMarks } from '@/lib/scene';

export const metadata: Metadata = { title: 'Editar instalación' };

export default async function PlacePage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  if (organizer.role !== 'admin' && organizer.role !== 'manager') notFound();
  const { id } = await params;
  const [centers, sports, places] = await Promise.all([listCenters(organizer.id), listSports(organizer.id), listPlaceRows(organizer.id)]);
  const place = places.find((p) => p.id === id);
  if (!place) notFound(); // No existe o es de un centro ajeno.
  return (
    <div className="place-page">
      <div><Link href="/panel/instalaciones">Instalaciones</Link><h1>{place.name}</h1><p className="subtitle">{centers.find((c) => c.id === place.centerId)?.name}</p></div>
      <PlaceEditor place={place} photos={await listPlacePhotos(organizer.id, place.id)} sports={sports.filter((s) => s.active || s.id === place.sportId)} centers={[]}
        others={placeMarks(places.filter((p) => p.active && p.id !== place.id), sports)} />
    </div>
  );
}
