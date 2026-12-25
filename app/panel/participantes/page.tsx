import type { Metadata } from 'next';
import { ParticipantList } from '@/components/participant-list';
import { requireManager } from '@/lib/auth';
import { ATTENDANCE, formatDate, formatShort } from '@/lib/event-options';
import { listCenters } from '@/lib/events';
import { listParticipants } from '@/lib/stats';

export const metadata: Metadata = { title: 'Participantes' };

export default async function ParticipantsPage() {
  const organizer = await requireManager();
  const admin = organizer.role === 'admin';
  const [people, centers] = await Promise.all([listParticipants(organizer.id), admin ? listCenters(organizer.id) : []]);
  return (
    <>
      <div>
        <h1>Participantes</h1>
        <p className="subtitle">{organizer.role === 'admin' ? 'Todas las personas que se han apuntado a alguna actividad'
          : organizer.role === 'manager' ? 'Personas apuntadas a actividades de tus centros' : 'Personas apuntadas a los eventos que has creado'}</p>
      </div>
      <ParticipantList manage={admin ? centers.map(({ id, name }) => ({ id, name })) : undefined} people={people
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'))
        .map((p) => ({
          ...p,
          activities: p.activities.map((a) => ({
            id: a.id, name: a.name, day: formatShort.format(new Date(a.startsAt)), date: formatDate.format(new Date(a.startsAt)),
            state: a.upcoming ? 'Próxima' : ATTENDANCE[a.attendance], result: a.upcoming ? 'upcoming' : a.attendance,
          })),
        }))} />
    </>
  );
}
