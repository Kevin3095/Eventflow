import type { Metadata } from 'next';
import Link from 'next/link';
import { EntryButton } from '@/components/check-in';
import { Icon } from '@/components/icon';
import { requireOrganizer } from '@/lib/auth';
import { formatLong, formatTime, initials } from '@/lib/event-options';
import { getEntry } from '@/lib/events';
import { isEntryCode } from '@/lib/qr';

export const metadata: Metadata = { title: 'Entrada', robots: { index: false, follow: false } };

/** Lo que se ve al leer un QR con la cámara normal del móvil. */
export default async function EntryPage({ params }: { params: Promise<{ code: string }> }) {
  const organizer = await requireOrganizer();
  const { code } = await params;
  const entry = isEntryCode(code) ? await getEntry(organizer.id, code) : null;
  if (!entry) {
    return (
      <>
        <h1>QR no reconocido</h1>
        <p className="card">No es de EventFlow, ya no vale o es de una actividad en la que no puedes pasar lista.</p>
        <Link className="button secondary" href="/panel/eventos">Ver eventos</Link>
      </>
    );
  }
  const problem = entry.eventStatus !== 'published' ? 'Esta actividad está cancelada.'
    : entry.status === 'waiting' ? 'Está en la lista de espera: no tiene plaza confirmada.'
      : entry.status === 'cancelled' ? 'Su plaza está cancelada.' : null;
  const here = entry.attendance === 'attended';
  return (
    <div className="entry">
      <div><h1>{entry.eventName}</h1><p className="subtitle">{formatLong(entry.startsAt)}</p></div>
      <section className="card">
        <span className="avatar" aria-hidden="true">{initials(entry.fullName)}</span>
        <h2>{entry.fullName}</h2>
        <p>{entry.centerName}</p>
        {problem ? <p className="bad"><Icon name="alert" /><b>{problem}</b></p>
          : <p><Icon name="check" /><b>{!here ? 'Tiene plaza' : entry.arrivedAt ? `Ha venido, ${formatTime.format(entry.arrivedAt)}` : 'Ya consta que ha venido'}</b></p>}
      </section>
      {!problem && !entry.open && <p className="notice">La asistencia se marca desde una hora antes de empezar.</p>}
      {/* Sigue a la vista después de marcar, para poder deshacerlo. */}
      {!problem && entry.open && <EntryButton key={code} eventId={entry.eventId} code={code} done={here} />}
      <Link href={`/panel/eventos/${entry.eventId}/inscritos`}>Ver toda la lista</Link>
    </div>
  );
}
