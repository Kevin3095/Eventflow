import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EventTabs } from '@/components/event-heading';
import { RegistrationManager } from '@/components/registration-manager';
import { StatusBadge } from '@/components/status-badge';
import { requireOrganizer } from '@/lib/auth';
import { ATTENDANCE, formatBrief, formatDate, formatLong, formatMoment, formatRecent, formatTime, formatWhen, type Person } from '@/lib/event-options';
import { sendsMail, writesMail } from '@/lib/mail';
import { coverOf } from '@/lib/event-cover';
import { getEvent, isUuid, listAttendance, listCenters, listPromoted, listRegistrations, type Registration } from '@/lib/events';

export const metadata: Metadata = { title: 'Inscritos' };

const otherState = (o: Registration['others'][number]) =>
  o.status === 'cancelled' ? 'Cancelada' : o.upcoming ? 'Próxima' : ATTENDANCE[o.attendance];

export default async function RegistrationsPage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event) notFound();
  // Quien colabora recibe solo nombre, centro y asistencia: el resto ni siquiera sale de la base de datos.
  const limited = organizer.role === 'collaborator';
  const [people, centers, promoted] = await Promise.all([
    limited
      ? listAttendance(organizer.id, id).then((rows) => rows.map((p): Person => ({
        ...p, email: '', status: 'active', createdAt: '', cancelledAt: null, promotedAt: null, selfCancelled: false, others: [],
        arrivedAt: p.arrivedAt && formatTime.format(p.arrivedAt),
      })))
      : listRegistrations(organizer.id, id).then((rows) => rows.map(({ createdAt, cancelledAt, promotedAt, arrivedAt, others, ...person }): Person => ({
        ...person,
        createdAt: person.position ? formatBrief.format(createdAt) : formatDate.format(createdAt),
        promotedAt: promotedAt && formatDate.format(promotedAt),
        cancelledAt: cancelledAt && formatDate.format(cancelledAt),
        arrivedAt: arrivedAt && formatTime.format(arrivedAt),
        others: others.map((o) => ({ id: o.id, name: o.name, state: otherState(o) })),
      }))),
    listCenters(organizer.id),
    limited || event.status !== 'published' || event.past ? [] : listPromoted(organizer.id, id),
  ]);
  const when = formatWhen(event.start, event.end);

  return (
      <RegistrationManager key={id} cover={coverOf(event)} eventId={id} eventName={event.name} when={`${formatLong(event.start)} · ${event.registrations} de ${event.capacity} plazas`}
        tabs={!limited && <EventTabs id={id} current="inscritos" status={event.status} past={event.past} />} open={event.attendanceOpen} capacity={Number(event.capacity)}
        limited={limited} started={event.started} editable={event.status === 'published'}
        badge={<StatusBadge status={event.status} past={event.past} full={event.registrations >= Number(event.capacity)} />}
        centers={centers.filter((c) => c.active)}
        people={people} sendsMail={sendsMail()} canWrite={!limited && writesMail()} closed={event.closed} past={event.past} deadline={formatMoment(event.deadline)}
        promoted={promoted.map((p) => ({
          id: p.id, fullName: p.fullName, email: p.email,
          reason: `${formatRecent(p.promotedAt)}: ${!p.fromName ? 'quedó una plaza libre' : p.fromSelf ? `${p.fromName} liberó la suya` : `se canceló la plaza de ${p.fromName}`}.`,
          // Sin el enlace privado: solo lo tiene la persona. Si lo ha perdido, se crea otro desde su ficha.
          mail: `mailto:${encodeURIComponent(p.email).replace('%40', '@')}?subject=${encodeURIComponent(`Ya tienes plaza en ${event.name}`)}&body=${encodeURIComponent(
            [`Hola, ${p.fullName}:`, `Ha quedado una plaza en ${event.name} y es tuya.`, `${when}\n${event.location}`,
              'Puedes verla en el enlace privado que guardaste al apuntarte. Si no puedes venir, libérala desde ahí para la siguiente persona.',
              'Si has perdido el enlace, responde a este correo y te doy otro.'].join('\n\n').replace(/\n/g, '\r\n'))}`,
        }))} />
  );
}
