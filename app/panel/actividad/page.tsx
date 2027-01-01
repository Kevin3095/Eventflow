import type { Metadata } from 'next';
import Link from 'next/link';
import { ACTIVITY_LIMIT, listActivity, listPeople, type Activity } from '@/lib/access';
import { requireAdmin } from '@/lib/auth';
import { formatDate } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { countDates } from '@/lib/repeat';

export const metadata: Metadata = { title: 'Actividad' };

const dates = (n: string | null) => `${countDates(Number(n))} de una actividad que se repite`;

const ACTIONS: Record<string, (target: string | null) => string> = {
  event_created: () => 'Creó un borrador',
  event_published: () => 'Publicó un evento',
  event_updated: () => 'Editó un evento',
  event_cancelled: () => 'Canceló un evento',
  event_draft: () => 'Devolvió un evento a borrador',
  event_archived: () => 'Archivó un evento',
  event_restored: () => 'Recuperó un evento archivado',
  event_featured: () => 'Destacó un evento en la portada',
  event_unfeatured: () => 'Quitó un evento de la portada',
  event_deleted: () => 'Eliminó un borrador',
  registration_added: () => 'Añadió a una persona',
  registration_updated: () => 'Corrigió los datos de una persona',
  registration_cancelled: () => 'Canceló una plaza',
  registration_link: () => 'Creó un enlace privado nuevo para una persona',
  place_given: () => 'Dio plaza a una persona en espera',
  waiting_removed: () => 'Quitó a una persona de la lista de espera',
  attendance: () => 'Pasó lista',
  person_corrected: () => 'Corrigió los datos de una persona en todas sus inscripciones',
  person_erased: () => 'Borró los datos de una persona',
  privacy_saved: () => 'Cambió el responsable de los datos',
  retention_saved: () => 'Cambió cuánto se guardan los datos',
  message_sent: (n) => `Escribió a ${n === '1' ? '1 persona' : `${n} personas`}`,
  event_announced: (n) => `Anunció la actividad a ${n === '1' ? '1 persona' : `${n} personas`}`,
  reminders_saved: () => 'Cambió los recordatorios',
  reviews_saved: () => 'Cambió la petición de opiniones',
  comment_removed: () => 'Borró un comentario',
  mail_text_saved: () => 'Cambió el texto de un correo',
  list_downloaded: () => 'Descargó la lista de inscritos',
  access_granted: (who) => `Dio acceso a ${who}`,
  access_changed: (who) => `Cambió el acceso de ${who}`,
  access_removed: (who) => `Quitó el acceso a ${who}`,
  access_restored: (who) => `Devolvió el acceso a ${who}`,
  link_created: (who) => `Creó un enlace nuevo para ${who}`,
  center_created: () => 'Añadió un centro',
  center_renamed: () => 'Cambió el nombre de un centro',
  center_activated: () => 'Activó un centro',
  center_deactivated: () => 'Desactivó un centro',
  place_created: () => 'Añadió una instalación',
  place_updated: () => 'Cambió una instalación',
  place_activated: () => 'Activó una instalación',
  place_deactivated: () => 'Desactivó una instalación',
  place_deleted: () => 'Eliminó una instalación',
  place_closed: () => 'Cerró una instalación',
  place_reserved: () => 'Reservó una instalación',
  place_opened: () => 'Quitó un cierre o una reserva',
  series_created: (n) => `Creó borradores de ${dates(n)}`,
  series_published: (n) => `Publicó ${dates(n)}`,
  series_updated: (n) => `Editó ${dates(n)}`,
  series_cancelled: (n) => `Canceló ${dates(n)}`,
  series_dates_added: (n) => `Añadió ${dates(n)}`,
  series_drafts_deleted: (n) => `Eliminó ${n === '1' ? '1 borrador' : `${n} borradores`} de una serie`,
  sport_created: () => 'Añadió un deporte',
  sport_renamed: () => 'Cambió el nombre de un deporte',
  sport_activated: () => 'Activó un deporte',
  sport_deactivated: () => 'Desactivó un deporte',
};
const describe = (a: Activity) => ACTIONS[a.action]?.(a.target) ?? a.action;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ persona?: string | string[] }> }) {
  const admin = await requireAdmin();
  const { persona } = await searchParams;
  const actorId = isUuid(persona) ? persona : undefined;
  const [people, activity] = await Promise.all([listPeople(admin.id), listActivity(admin.id, actorId)]);
  return (
    <>
      <div>
        <h1>Actividad</h1>
        <p className="subtitle">Quién ha hecho qué en el panel. Solo la ves tú.</p>
      </div>
      <form className="filter" key={actorId}>
        <div className="field">
          <label htmlFor="persona">Persona</label>
          <select id="persona" name="persona" defaultValue={actorId ?? ''}>
            <option value="">Todas las personas</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
          </select>
        </div>
        <button className="button secondary">Filtrar</button>
        {actorId && <Link href="/panel/actividad">Quitar filtros</Link>}
      </form>
      {activity.length === 0 ? <p className="card">Todavía no hay actividad.</p> : (
        <table className="events activity">
          <thead><tr><th scope="col">Cuándo</th><th scope="col">Quién</th><th scope="col">Qué hizo</th><th scope="col">Dónde</th></tr></thead>
          <tbody>
            {activity.map((a) => (
              <tr key={a.id}><td>{formatDate.format(a.createdAt)}</td><td><b>{a.actor}</b></td><td>{describe(a)}</td><td>{a.place}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {activity.length === ACTIVITY_LIMIT && <p className="hint">Se muestran las {ACTIVITY_LIMIT} anotaciones más recientes.</p>}
    </>
  );
}
