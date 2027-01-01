import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/icon';
import { MailOff } from '@/components/mail-off';
import { AutomaticForm, MailTextsManager, RetryNotice } from '@/components/notices';
import { requireManager, type Organizer } from '@/lib/auth';
import { formatLong, formatRecent } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { MAIL_LIMIT, mailMode } from '@/lib/mail';
import { MAIL_KINDS, ORIGINAL, type EditableKind, type MailKind } from '@/lib/mail-templates';
import { getReviewSettings } from '@/lib/reviews';
import { getNoticeStatus, getReminderSettings, listMailTexts, listNoticeEvents, listNotices, listUpcomingReminders, type Notice } from '@/lib/notices';

export const metadata: Metadata = { title: 'Avisos' };

type Search = Partial<Record<'ver' | 'tipo' | 'actividad' | 'correo', string | string[]>>;
const VIEWS = { enviados: 'Enviados', recordatorios: 'Recordatorios', textos: 'Textos' } as const;
/** Los que hablan de una actividad. */
const SHOWN = Object.keys(MAIL_KINDS).filter((k) => !['subscribe', 'access', 'reset'].includes(k)) as MailKind[];

const people = (n: number) => (n === 1 ? '1 persona' : `${n} personas`);

function State({ notice: n, saved }: { notice: Notice; saved: boolean }) {
  const waiting = n.people - n.sent - n.failed;
  const done = saved ? 'Guardado' : 'Enviado';
  if (n.failed) return <b className="bad">{n.failed === n.people ? 'No ha salido' : `${n.failed} de ${n.people} no han salido`}</b>;
  if (waiting) return <>{n.sent ? `En cola: faltan ${waiting}` : 'En cola'}</>;
  return <b className="sent"><Icon name="check" />{done}</b>;
}

async function Sent({ organizer, search }: { organizer: Organizer; search: Search }) {
  const kind = SHOWN.find((k) => k === search.tipo) ?? null;
  const eventId = isUuid(search.actividad) ? search.actividad : null;
  const [status, notices, events, upcoming, settings] = await Promise.all([
    getNoticeStatus(organizer.id), listNotices(organizer.id, kind, eventId), listNoticeEvents(organizer.id),
    listUpcomingReminders(organizer.id), getReminderSettings(organizer.id)]);
  const saved = mailMode() !== 'real';
  return (
    <>
      <dl className="card notice-numbers">
        <div><dt>{saved ? 'Guardados hoy' : 'Enviados hoy'}</dt><dd>{status.sentToday}{!saved && ` de ${MAIL_LIMIT}`}</dd></div>
        <div><dt>En cola</dt><dd>{status.queued}</dd></div>
        <div><dt>No han salido</dt><dd>{status.failed.length}</dd></div>
      </dl>
      {status.failed.map((m) => (
        <section className="card failed-notice" key={m.id}>
          <div><b>No ha salido el correo a {m.to}</b><p className="muted">{MAIL_KINDS[m.kind]}{m.event && `, ${m.event}`}. Tres intentos.</p></div>
          <RetryNotice id={m.id} to={m.to} />
        </section>
      ))}
      <div className="notice-layout">
        <div className="stack">
          <form className="filter" key={`${kind}|${eventId}`}>
            <div className="field">
              <label htmlFor="tipo">Tipo de aviso</label>
              <select id="tipo" name="tipo" defaultValue={kind ?? ''}>
                <option value="">Todos los avisos</option>
                {SHOWN.map((k) => <option key={k} value={k}>{MAIL_KINDS[k]}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="actividad">Actividad</label>
              <select id="actividad" name="actividad" defaultValue={eventId ?? ''}>
                <option value="">Todas las actividades</option>
                {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <button className="button secondary">Filtrar</button>
            {(kind || eventId) && <Link href="/panel/avisos">Quitar filtros</Link>}
          </form>
          {notices.length === 0 ? (
            <p className="card">{kind || eventId ? 'Ningún aviso coincide con estos filtros.' : 'Todavía no hay avisos. Aparecerán aquí cuando alguien se apunte.'}</p>
          ) : (
            <table className="events notices">
              <thead><tr><th scope="col">Aviso</th><th scope="col">Para</th><th scope="col">Cuándo</th><th scope="col">Estado</th></tr></thead>
              <tbody>
                {notices.map((n, i) => (
                  <tr key={`${n.kind}|${n.eventId}|${n.at.getTime()}|${n.subject}|${i}`}>
                    <td><span>{MAIL_KINDS[n.kind]}{n.subject && `: ${n.subject}`}</span><Link className="email" href={`/panel/eventos/${n.eventId}`}>{n.eventName}</Link></td>
                    <td>{people(n.people)}</td>
                    <td>{formatRecent(n.at)}</td>
                    <td><State notice={n} saved={saved} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="hint">Se muestran los avisos de los últimos 30 días.</p>
        </div>
        <section className="card">
          <h2>Próximos recordatorios</h2>
          <p className="muted">{settings.enabled ? `Salen solos, el día antes a las ${settings.time}.` : 'Están quitados para todos los centros.'}</p>
          {upcoming.length > 0 ? (
            <ul className="rows">{upcoming.map((r) => (
              <li key={r.id}><p><b>{r.name}</b><br /><span className="muted">{formatLong(r.at)} · {people(r.people)}</span></p></li>
            ))}</ul>
          ) : settings.enabled && <p>No hay ninguno pendiente.</p>}
          {organizer.role === 'admin' && <p><Link href="/panel/avisos?ver=recordatorios">Cambiar la hora</Link></p>}
        </section>
      </div>
    </>
  );
}

async function Reminders({ organizer }: { organizer: Organizer }) {
  const [settings, reviews] = await Promise.all([getReminderSettings(organizer.id), getReviewSettings(organizer.id)]);
  const isAdmin = organizer.role === 'admin';
  return (
    <div className="data-settings">
      <section className="card stack">
        <div><h2>Recordatorio antes de la actividad</h2><p className="hint">Para todos los centros. Solo lo cambia la administración general.</p></div>
        {isAdmin ? <AutomaticForm kind="reminder" {...settings} />
          : <p><b>{settings.enabled ? `Sale el día antes, a las ${settings.time}.` : 'Ahora están quitados.'}</b></p>}
      </section>
      <section className="card stack">
        <h2>Cómo funciona el recordatorio</h2>
        <ul className="bullets">
          <li>Lo reciben quienes tienen plaza. La lista de espera, no.</li>
          <li>Lleva el día, la hora, el lugar, qué llevar y un botón para liberar la plaza.</li>
          <li>Quien se apunta después de esa hora no lo recibe: acaba de llegarle la confirmación.</li>
          <li>Si cambias la fecha, el recordatorio también se mueve.</li>
          <li>Si la cancelas, no sale.</li>
          <li>Si un correo no llega a salir antes de que empiece la actividad, ya no se envía.</li>
        </ul>
        {isAdmin && <Link href="/panel/avisos?ver=textos&correo=reminder">Ver el correo</Link>}
      </section>
      <section className="card stack">
        <div><h2>Opinión después de la actividad</h2><p className="hint">Para todos los centros. Solo lo cambia la administración general.</p></div>
        {isAdmin ? <AutomaticForm kind="review" {...reviews} />
          : <p><b>{reviews.enabled ? `Se pide el día después, a las ${reviews.time}.` : 'Ahora no se pide.'}</b></p>}
      </section>
      <section className="card stack">
        <h2>Cómo funciona la opinión</h2>
        <ul className="bullets">
          <li>La recibe solo quien está marcado como «Asistió». <b>Si no pasas lista, no se envía.</b></li>
          <li>Un correo por persona y actividad. No se insiste.</li>
          <li>Se puede responder durante dos semanas.</li>
          <li>Si pasas lista más tarde también sale, mientras dure ese plazo.</li>
          <li>La ves sin nombres, y solo cuando hay tres o más.</li>
          <li>Cuenta para el límite gratuito de {MAIL_LIMIT} correos al día. Si se llena, sale al día siguiente.</li>
        </ul>
        {isAdmin && <Link href="/panel/avisos?ver=textos&correo=review">Ver el correo</Link>}
      </section>
    </div>
  );
}

export default async function NoticesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const organizer = await requireManager();
  const search = await searchParams;
  const view = typeof search.ver === 'string' && Object.hasOwn(VIEWS, search.ver) ? search.ver as keyof typeof VIEWS : 'enviados';
  const isAdmin = organizer.role === 'admin';
  if (view === 'textos' && !isAdmin) notFound();
  const kind = typeof search.correo === 'string' && Object.hasOwn(ORIGINAL, search.correo) ? search.correo as EditableKind : 'confirmed';
  return (
    <>
      <div>
        <h1>Avisos</h1>
        <p className="subtitle">Los correos que reciben las personas</p>
      </div>
      <nav className="tabs" aria-label="Avisos">
        {Object.entries(VIEWS).filter(([key]) => isAdmin || key !== 'textos').map(([key, label]) => (
          <Link key={key} href={key === 'enviados' ? '/panel/avisos' : `/panel/avisos?ver=${key}`} aria-current={key === view ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>
      <MailOff />
      {view === 'enviados' && <Sent organizer={organizer} search={search} />}
      {view === 'recordatorios' && <Reminders organizer={organizer} />}
      {view === 'textos' && <MailTextsManager texts={await listMailTexts(organizer.id)} kind={kind} />}
    </>
  );
}
