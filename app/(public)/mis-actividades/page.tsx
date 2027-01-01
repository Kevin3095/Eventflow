import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AccountDetails, LoginRequest } from '@/components/account';
import { EventPhoto } from '@/components/event-photo';
import { Court, Icon } from '@/components/icon';
import { Stars } from '@/components/stars';
import { formatLong, formatShort } from '@/lib/event-options';
import { sendsMail, writesMail } from '@/lib/mail';
import { ownPath, reviewPath } from '@/lib/own-registration';
import { getPerson, listOwnActivities, type OwnActivity } from '@/lib/participant';
import { ACCOUNT } from '@/lib/participant-links';
import { listActiveCenters } from '@/lib/public-events';

export const metadata: Metadata = { title: 'Mis actividades', robots: { index: false, follow: false } };

const TABS = { proximas: 'Próximas', historial: 'Historial', datos: 'Mis datos' } as const;
type Tab = keyof typeof TABS;
const NOTICES: Record<string, [ok: boolean, text: string]> = {
  caducado: [false, 'Este enlace ya se ha usado o ha caducado. Pide otro.'],
  borrada: [true, 'Cuenta borrada. Tus plazas siguen siendo tuyas.'],
};

function Upcoming({ activity: a, now }: { activity: OwnActivity; now: number }) {
  const cancelled = a.eventStatus === 'cancelled';
  const late = a.status === 'waiting' && a.startsAt.getTime() <= now;
  return (
    <article className="mine">
      <div className={`mine-photo ${a.category}`}>{a.photo ? <EventPhoto photo={{ ...a.photo, alt: '' }} sizes="(min-width: 64rem) 25rem, 100vw" /> : <Court />}</div>
      <div>
        <p className={cancelled ? 'mine-state bad' : 'mine-state'}>{cancelled ? 'Cancelada' : a.status === 'active' ? 'Tienes plaza' : late ? 'No has conseguido plaza' : `Lista de espera: ${a.place}.º puesto`}</p>
        <h2>{a.name}</h2>
        <p>{formatLong(a.startsAt)}<br />{a.location}</p>
        <div className="row-actions">
          {cancelled || late ? <Link className="button secondary neutral" href={ownPath(a.id)}>Ver<span className="sr-only"> {a.name}</span></Link>
            : a.status === 'waiting' ? <Link className="button secondary neutral" href={`${ownPath(a.id)}#liberar`}>Salir de la lista<span className="sr-only"> de {a.name}</span></Link> : (
              <>
                <Link className="button" href={`${ownPath(a.id)}#qr`}><Icon name="qr" />Mi QR<span className="sr-only"> de {a.name}</span></Link>
                <Link className="button secondary neutral" href={ownPath(a.id)}>Ver o liberar<span className="sr-only"> {a.name}</span></Link>
              </>
            )}
        </div>
      </div>
    </article>
  );
}

function History({ activities }: { activities: OwnActivity[] }) {
  if (!activities.length) return <p className="card">Aquí verás las actividades a las que hayas ido.</p>;
  const came = activities.filter((a) => a.attendance === 'attended');
  const sports = new Set(came.map((a) => a.sport).filter(Boolean)).size;
  const since = came.at(-1)?.startsAt.toLocaleDateString('es-ES', { year: 'numeric', timeZone: 'Europe/Madrid' });
  return (
    <div className="history">
      {came.length > 0 && <dl><div><dt>Actividades</dt><dd>{came.length}</dd></div>{sports > 0 && <div><dt>Deportes</dt><dd>{sports}</dd></div>}<div><dt>Desde</dt><dd>{since}</dd></div></dl>}
      <ul>
        {activities.map((a) => (
          <li key={a.id} className="card">
            <div><h2>{a.name}</h2>{a.rating && <Stars rating={a.rating} />}</div>
            <p className="muted">{formatShort.format(a.startsAt)} · {a.attendance === 'attended' ? 'Viniste' : a.attendance === 'absent' ? 'No viniste' : 'Sin pasar lista'}</p>
            {a.attendance === 'attended' && (
              <p className="history-links">
                {a.visible && a.canReview && !a.rating && <Link href={reviewPath(a.id)}>Dar mi opinión<span className="sr-only"> de {a.name}</span></Link>}
                <a href={`${ACCOUNT}/${a.id}/justificante`} download>Descargar justificante<span className="sr-only"> de {a.name}</span></a>
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ver?: string | string[]; aviso?: string | string[] }> }) {
  const { ver, aviso } = await searchParams;
  const person = await getPerson();
  const notice = typeof aviso === 'string' && Object.hasOwn(NOTICES, aviso) ? NOTICES[aviso] : null;
  if (!person) {
    if (!writesMail()) notFound();
    return (
      <section className="wrap section notices-page">
        <h1>Mis actividades</h1>
        {notice && <p className={`notice ${notice[0] ? 'ok' : 'error'}`} role="status">{notice[1]}</p>}
        <p>Escribe tu correo y te enviamos un enlace para entrar. No hay contraseña que recordar.</p>
        <LoginRequest mail={sendsMail()} />
        <div className="optional">
          <h2>No es obligatorio</h2>
          <p>Puedes seguir apuntándote sin cuenta y usar el enlace privado de cada plaza. La cuenta las reúne todas, también las anteriores.</p>
        </div>
      </section>
    );
  }
  const tab: Tab = typeof ver === 'string' && Object.hasOwn(TABS, ver) ? ver as Tab : 'proximas';
  const now = new Date().getTime();
  const all = await listOwnActivities();
  const next = all.filter((a) => a.endsAt.getTime() > now && a.visible);
  const past = all.filter((a) => a.endsAt.getTime() <= now && a.status === 'active' && a.eventStatus === 'published').reverse();
  return (
    <div className="account">
      <section className="account-head">
        <div className="wrap">
          <h1>{person.fullName ? `Hola, ${person.fullName.split(/\s+/)[0]}` : 'Hola'}</h1>
          <nav className="tabs" aria-label="Mi cuenta">{Object.entries(TABS).map(([key, label]) => (
            <Link key={key} href={key === 'proximas' ? ACCOUNT : `${ACCOUNT}?ver=${key}`} aria-current={key === tab ? 'page' : undefined}>{label}</Link>
          ))}</nav>
        </div>
      </section>
      <div className="wrap account-body">
        {tab === 'proximas' && (next.length > 0 ? <div className="mine-list">{next.map((a) => <Upcoming key={a.id} activity={a} now={now} />)}</div> : (
          <div className="nothing"><h2>No tienes nada pendiente</h2><p>Cuando te apuntes con {person.email}, lo verás aquí.</p><Link className="button" href="/?vista=lista">Ver actividades</Link></div>
        ))}
        {tab === 'historial' && <History activities={past} />}
        {tab === 'datos' && <AccountDetails key={`${person.fullName}${person.centerId}`} person={person} centers={await listActiveCenters()} announcements={writesMail()} />}
      </div>
    </div>
  );
}
