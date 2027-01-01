'use client';

import Link from 'next/link';
import { useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from 'react';
import {
  addRegistration, cancelRegistration, givePlace, markNotified, markRestAbsent, removeFromWaitlist, renewLink, setAttendance, updateRegistration,
} from '@/app/panel/eventos/[id]/inscritos/actions';
import { NewLink } from '@/components/access-link';
import { Dialog, openDialog } from '@/components/dialog';
import { DownloadList } from '@/components/downloads';
import { EventHeading } from '@/components/event-heading';
import { Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { PersonForm } from '@/components/person-form';
import type { Cover } from '@/lib/event-cover';
import { ATTENDANCE, initials, plain, type Attendance, type Person } from '@/lib/event-options';

type Props = {
  eventId: string; eventName: string; when: string; capacity: number; cover: Cover; badge: ReactNode; tabs: ReactNode;
  /** Solo pasar lista: sin correos, fechas, cambios ni descarga. */
  limited: boolean;
  /** Ya se puede pasar lista: desde una hora antes de empezar. */
  open: boolean;
  started: boolean;
  /** El evento admite cambios (está publicado). */
  editable: boolean;
  centers: { id: string; name: string }[];
  people: Person[];
  /** El plazo ha terminado: las plazas libres ya no se dan solas. */
  closed: boolean;
  past: boolean;
  deadline: string;
  /** Han conseguido plaza y nadie les ha avisado. */
  promoted: { id: string; fullName: string; email: string; reason: string; mail: string }[];
  /** Se envían correos de verdad. */
  sendsMail: boolean;
  /** Puede escribir un correo a los apuntados. */
  canWrite: boolean;
};
type View = 'all' | 'waiting' | Attendance | 'cancelled';
type Side = { kind: 'add' } | { kind: 'person' | 'edit'; id: string } | null;

function AttendanceButtons({ person, onMark }: { person: Person; onMark: (value: Attendance) => void }) {
  return (
    <div className="attendance" role="group" aria-label={`Asistencia de ${person.fullName}`}>
      {(['attended', 'absent'] as const).map((value) => {
        const on = person.attendance === value;
        return (
          <button key={value} type="button" className={value} aria-pressed={on} onClick={() => { if (!on) onMark(value); }}>
            {on && <Icon name={value === 'attended' ? 'check' : 'close'} />}{ATTENDANCE[value]}
          </button>
        );
      })}
    </div>
  );
}

/** Enlace privado nuevo para quien lo ha perdido o se apuntó sin él. */
function PersonLink({ person }: { person: Person }) {
  const [state, setState] = useState<{ message?: string; path?: string }>({});
  const [pending, startTransition] = useTransition();
  if (state.path) {
    return (
      <NewLink path={state.path} title="Envíale su enlace" label="Enlace privado" message="Este es tu enlace privado de EventFlow. No lo compartas:"
        hint={`Con él ${person.fullName} puede ver su inscripción o dejarla. El anterior ya no sirve, y este no se volverá a mostrar.`} />
    );
  }
  return (
    <section>
      <h3>Enlace privado</h3>
      <p className="hint">Si lo ha perdido, crea otro. El anterior dejará de servir.</p>
      {state.message && <p className="notice error" role="alert">{state.message}</p>}
      <button className="button secondary" type="button" disabled={pending} onClick={() => startTransition(async () => setState(await renewLink(person.id)))}>
        <Icon name="link" />Crear enlace nuevo</button>
    </section>
  );
}

// Se filtra en el navegador para que los nombres y correos buscados no queden en la URL.
export function RegistrationManager({ eventId, eventName, when, capacity, cover, badge, tabs, limited, open, started, editable, centers, people, closed, past, deadline, promoted, sendsMail, canWrite }: Props) {
  const [shown, showAttendance] = useOptimistic(people, (list, change: { id: string; attendance: Attendance }) =>
    list.map((p) => (p.id === change.id ? { ...p, attendance: change.attendance } : p)));
  const [pending, startTransition] = useTransition();
  const waiting = people.filter((p) => p.status === 'waiting');
  const [chosen, setView] = useState<View>(waiting.length && !open ? 'waiting' : 'all');
  const view = chosen === 'waiting' && !waiting.length ? 'all' : chosen; // La lista se puede vaciar.
  const [search, setSearch] = useState('');
  const [center, setCenter] = useState('');
  const [side, setSide] = useState<Side>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [cancelling, setCancelling] = useState<Person | null>(null);
  const [closing, setClosing] = useState(false);
  const sideTitle = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const active = shown.filter((p) => p.status === 'active');
  const count = (value: Attendance) => active.filter((p) => p.attendance === value).length;
  const [attended, absent, unmarked] = [count('attended'), count('absent'), count('pending')];
  const marked = attended + absent;
  const spots = Math.max(0, capacity - active.length);
  const canMark = editable && open;

  const canScan = canMark && !past && active.length > 0;

  const first = waiting[0];
  const canGive = editable && !past && spots > 0;

  const views: [View, string, number][] = [
    ...(waiting.length ? [['waiting', 'En espera', waiting.length]] as [View, string, number][] : []),
    ['all', 'Todas', active.length],
    ...(open ? [['pending', 'Sin marcar', unmarked], ['attended', 'Asistieron', attended], ['absent', 'No asistieron', absent]] as [View, string, number][] : []),
    ...(limited ? [] : [['cancelled', 'Canceladas', shown.length - active.length - waiting.length]] as [View, string, number][]),
  ];
  const inView = (p: Person) => (view === 'cancelled' || view === 'waiting' ? p.status === view
    : p.status === 'active' && (view === 'all' || p.attendance === view));
  const term = plain(search.trim());
  const found = shown.filter((p) => inView(p) && (!center || p.centerName === center)
    && (plain(p.fullName).includes(term) || plain(p.email).includes(term)));
  const centerNames = [...new Set(people.map((p) => p.centerName))].sort((a, b) => a.localeCompare(b, 'es'));
  const arrivals = view !== 'cancelled' && view !== 'waiting' && active.some((p) => p.arrivedAt);
  const person = side && side.kind !== 'add' ? shown.find((p) => p.id === side.id) : undefined;

  // En el móvil se pasa lista a pie de pista: se empieza por quien falta por marcar.
  const startWithUnmarked = canMark && unmarked > 0;
  useEffect(() => {
    if (startWithUnmarked && window.matchMedia('(max-width: 40rem)').matches) setView('pending');
    // Solo al abrir la página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Al abrir el lateral se lleva el foco a su título; al cerrarlo, vuelve al botón que lo abrió.
  const sideKey = side && (side.kind === 'add' ? 'add' : `${side.kind}-${side.id}`);
  useEffect(() => {
    if (sideKey) sideTitle.current?.focus();
    else if (opener.current) {
      (opener.current.isConnected ? opener.current : summary.current)?.focus();
      opener.current = null;
    }
  }, [sideKey]);
  useEffect(() => { if (cancelling) openDialog(dialog.current); }, [cancelling]);

  function openSide(next: NonNullable<Side>, from: HTMLElement) {
    opener.current = from;
    setNotice(null);
    setSide(next);
  }

  function mark(p: Person, value: Attendance) {
    setNotice(null);
    // Si la persona deja de estar a la vista, el foco no puede quedarse en un botón que desaparece.
    if (view !== 'all' && view !== value && !side) summary.current?.focus({ preventScroll: true });
    startTransition(async () => {
      showAttendance({ id: p.id, attendance: value });
      const { message } = await setAttendance(p.id, value);
      setNotice(message ? { ok: false, text: message } : { ok: true, text: `${p.fullName}: ${ATTENDANCE[value].toLowerCase()}.` });
    });
  }

  function act(action: (id: string) => Promise<{ message?: string }>, id: string, done: string) {
    dialog.current?.close();
    setNotice(null);
    summary.current?.focus({ preventScroll: true }); // El botón pulsado desaparece.
    startTransition(async () => {
      const { message } = await action(id);
      setNotice(message ? { ok: false, text: message } : { ok: true, text: done });
      if (!message) setSide(null);
    });
  }

  const scan = `/panel/eventos/${eventId}/inscritos/escanear`;
  const addable = !limited && editable && spots > 0;

  return (
    <>
      <EventHeading id={limited ? null : eventId} name={eventName} when={when} cover={cover}>
        <div className="row-actions">
          {canScan && <Link className="button bright scan" href={scan}><Icon name="qr" />Escanear QR</Link>}
          {addable && (
            <button className={canScan ? 'button ghost scan' : 'button bright'} type="button" onClick={(e) => openSide({ kind: 'add' }, e.currentTarget)}><Icon name="plus" />Añadir persona</button>
          )}
          {canWrite && editable && !started && active.length + waiting.length > 0 && (
            <Link className="button ghost" href={`/panel/eventos/${eventId}/escribir`}><Icon name="mail" /><span>Escribir<span className="wide-only"> a los apuntados</span></span></Link>
          )}
          {!limited && people.length > 0 && <DownloadList eventId={eventId} />}
        </div>
      </EventHeading>
      {open && active.length > 0 ? (
        <section className="attendance-summary" aria-label="Resumen de asistencia">
          <dl>
            <div className="attended"><dt>Asistieron</dt><dd>{attended}</dd></div>
            <div className="absent"><dt>No asistieron</dt><dd>{absent}</dd></div>
            <div className="unmarked"><dt>Sin marcar</dt><dd>{unmarked}</dd></div>
            <div><dt>Asistencia</dt><dd>{marked ? `${Math.round((attended / marked) * 100)} %` : '—'}</dd></div>
          </dl>
          <div className="split" aria-hidden="true">
            <i className="attended" style={{ flexGrow: attended }} /><i className="absent" style={{ flexGrow: absent }} /><i style={{ flexGrow: unmarked }} />
          </div>
        </section>
      ) : null}
      {tabs}
      <div className="list-state">
      {badge}
      <div className={`occupancy wide ${open ? 'wide-only' : ''}`}>
        <p><b>{active.length} de {capacity} plazas ocupadas{waiting.length > 0 && ` · ${waiting.length} en espera`}</b></p>
        <Occupancy taken={active.length} capacity={capacity} />
        {!limited && editable && spots === 0 && <p className="hint">{waiting.length > 0 && !closed
          ? 'Completo. Si cancelas una plaza, pasa a la primera persona en espera.' : 'Completo. Para añadir a alguien, libera una plaza.'}</p>}
        {editable && !open && active.length > 0 && <p className="hint">Una hora antes de empezar podrás pasar lista aquí y escanear los QR.</p>}
      </div>
      </div>
      {promoted.map((p) => (
        <section className="call" key={p.id} aria-label={`Avisar a ${p.fullName}`}>
          <div>
            <h2>{p.fullName} tiene plaza y aún no lo sabe</h2>
            <p>{p.reason} {sendsMail ? 'El correo aún no ha salido. Si corre prisa, avísale tú.' : 'EventFlow no envía correos, avísale tú.'}</p>
          </div>
          <div className="row-actions">
            <a className="button bright" href={p.mail}><Icon name="mail" />Escribir correo<span className="sr-only"> a {p.fullName}</span></a>
            <button className="button ghost" type="button" disabled={pending} onClick={() => act(markNotified, p.id, `${p.fullName} ya lo sabe.`)}>
              <Icon name="check" />Ya le he avisado<span className="sr-only"> a {p.fullName}</span></button>
          </div>
        </section>
      ))}
      {canGive && waiting.length > 0 && (
        <section className="call" aria-label="Plazas libres">
          <div>
            <h2>{spots === 1 ? 'Hay una plaza libre' : `Hay ${spots} plazas libres`}</h2>
            <p>El plazo ya ha terminado, así que no se da{spots > 1 && 'n'} sola{spots > 1 && 's'}. Escribe antes a la persona para saber si puede venir.</p>
          </div>
        </section>
      )}
      <div aria-live="polite">
        {!pending && notice && <p className={`notice ${notice.ok ? 'ok' : 'error'}`}>{notice.text}</p>}
      </div>

      <div className={`people ${side ? 'with-side' : ''}`}>
        <div className="people-list">
          {people.length === 0 ? <p className="card">Todavía no se ha inscrito nadie.</p> : (
            <>
              <div className="tabs" role="group" aria-label="Mostrar inscripciones">
                {views.map(([key, label, total]) => (
                  <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{label} <span>{total}</span></button>
                ))}
              </div>
              <div className="columns people-filter">
                <div className="field">
                  <label htmlFor="buscar">{limited ? 'Buscar por nombre' : 'Buscar por nombre o correo'}</label>
                  <input id="buscar" type="search" autoComplete="off" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="centro">Centro</label>
                  <select id="centro" value={center} onChange={(e) => setCenter(e.target.value)}>
                    <option value="">Todos los centros</option>
                    {centerNames.map((name) => <option key={name}>{name}</option>)}
                  </select>
                </div>
              </div>
              <p className="hint" role="status" ref={summary} tabIndex={-1}>{found.length === 1 ? '1 inscripción' : `${found.length} inscripciones`}</p>
              {found.length === 0 ? (
                <p className="card">{term || center ? 'Nadie coincide con la búsqueda.'
                  : view === 'pending' ? 'No queda nadie por marcar.' : 'No hay nadie en esta lista.'}</p>
              ) : (
                <table className={`events ${view === 'waiting' ? 'waiting-list' : ''}`}>
                  <thead>
                    <tr>
                      {view === 'waiting' && <th scope="col">Puesto</th>}
                      <th scope="col">Persona</th><th scope="col">Centro de trabajo</th>{arrivals && <th scope="col">Llegada</th>}
                      <th scope="col">{view === 'cancelled' ? 'Cancelada' : view === 'waiting' ? 'En la lista desde' : open || limited ? 'Asistencia' : 'Fecha de inscripción'}</th>
                      <th scope="col"><span className="sr-only">{view === 'waiting' ? 'Acciones' : 'Ficha'}</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {found.map((p) => (
                      <tr key={p.id} className={person?.id === p.id ? 'selected' : undefined}>
                        {p.position && <td className="position"><span className="sr-only">Puesto </span>{p.position}</td>}
                        <td>
                          <div className="with-tile">
                            <span className="avatar" aria-hidden="true">{initials(p.fullName)}</span>
                            <div>{p.fullName}{!limited && <span className="email">{p.email}</span>}</div>
                          </div>
                        </td>
                        <td>{p.centerName}</td>
                        {arrivals && <td className={p.arrivedAt ? 'arrival' : 'arrival none'}>{p.arrivedAt && <><Icon name="qr" /><span className="mobile-only">Llegó a las </span>{p.arrivedAt}</>}</td>}
                        <td>{p.position ? <><span className="mobile-only">En la lista desde el </span>{p.createdAt}</> : p.cancelledAt ? <><span className="mobile-only">Cancelada: </span>{p.cancelledAt}</>
                          : canMark ? <AttendanceButtons person={p} onMark={(value) => mark(p, value)} />
                            : open ? ATTENDANCE[p.attendance]
                              : limited ? 'Aún no ha empezado'
                              : <><span className="mobile-only">Inscripción: </span>{p.createdAt}</>}</td>
                        <td className={p.position ? 'waiting-actions' : undefined}>
                          {p.position && canGive && <button className={`button ${p.id === first?.id ? '' : 'secondary'}`} type="button" disabled={pending}
                            onClick={() => act(givePlace, p.id, `${p.fullName} ya tiene plaza. Díselo si aún no lo sabe.`)}>Dar plaza<span className="sr-only"> a {p.fullName}</span></button>}
                          <button className="text-button" type="button" onClick={(e) => openSide({ kind: 'person', id: p.id }, e.currentTarget)}>
                            Ficha<span className="sr-only"> de {p.fullName}</span></button>
                          {p.position && editable && <button className="text-button danger" type="button" disabled={pending}
                            onClick={() => { setNotice(null); setCancelling(p); }}>Quitar<span className="sr-only"> a {p.fullName}</span></button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {canMark && started && unmarked > 0 && view !== 'cancelled' && view !== 'waiting' && (
                <section className="card closing">
                  <div><h2>¿Ya no va a llegar nadie más?</h2><p className="muted">Marca de una vez a {unmarked === 1 ? 'la persona que sigue' : `las ${unmarked} personas que siguen`} sin marcar.</p></div>
                  <button className="button secondary" type="button" onClick={() => setClosing(true)}>Marcar que no {unmarked === 1 ? 'ha' : 'han'} venido</button>
                </section>
              )}
              {view === 'waiting' && editable && !closed && (
                <p className="hint">Las plazas que se liberen se dan solas, por orden, hasta el {deadline}. Después decides tú con «Dar plaza».</p>
              )}
            </>
          )}
        </div>

        {side && (
          <aside className="side" aria-labelledby="titulo-lateral">
            <div className={`side-head ${side.kind === 'person' ? '' : 'form'}`}>
              {person && side.kind === 'person' && <span className="avatar" aria-hidden="true">{initials(person.fullName)}</span>}
              <div>
                <h2 id="titulo-lateral" ref={sideTitle} tabIndex={-1}>
                  {side.kind === 'add' ? 'Añadir persona' : side.kind === 'edit' ? 'Corregir datos' : person?.fullName ?? 'Inscripción no disponible'}
                </h2>
                <p>{side.kind === 'add' ? (spots === 1 ? 'Queda 1 plaza' : `Quedan ${spots} plazas`) : person?.email}</p>
              </div>
              <button className="close" type="button" aria-label="Cerrar" onClick={() => setSide(null)}><Icon name="close" /></button>
            </div>
            {side.kind === 'add' && waiting.length > 0 && (
              <p className="notice warning">{waiting.length === 1 ? 'Hay 1 persona esperando' : `Hay ${waiting.length} personas esperando`}. Quien añadas aquí ocupará la plaza antes.</p>
            )}
            {side.kind === 'add' && (
              <PersonForm key="add" mail={sendsMail} centers={centers} save={(data) => addRegistration(eventId, data)} onSaved={(name, another) => {
                if (another && spots > 1) return true;
                setSide(null);
                setNotice({ ok: true, text: `${name} ya está en la lista.` });
                return false;
              }} />
            )}
            {side.kind === 'edit' && person && (
              <PersonForm key={person.id} centers={centers} person={person} save={(data) => updateRegistration(person.id, data)} onSaved={() => {
                setSide({ kind: 'person', id: person.id });
                setNotice({ ok: true, text: 'Datos corregidos.' });
                return false;
              }} />
            )}
            {side.kind === 'person' && person && (
              <div className="side-body">
                {editable && person.status === 'active' && (
                  <section>
                    <h3>Asistencia</h3>
                    {open ? (
                      <>
                        <AttendanceButtons person={person} onMark={(value) => mark(person, value)} />
                        {person.attendance !== 'pending' && (
                          <button className="text-button" type="button" onClick={() => mark(person, 'pending')}>Dejar sin marcar</button>
                        )}
                      </>
                    ) : <p className="hint">Se marca desde una hora antes de empezar.</p>}
                  </section>
                )}
                <dl>
                  {person.arrivedAt && <div><dt>Llegada</dt><dd>{person.arrivedAt}, con su QR</dd></div>}
                  <div><dt>Centro de trabajo</dt><dd>{person.centerName}</dd></div>
                  {!limited && <><div><dt>{person.position ? 'En la lista desde' : 'Se inscribió'}</dt><dd>{person.createdAt}</dd></div>
                  {person.promotedAt && <div><dt>Consiguió la plaza</dt><dd>{person.promotedAt}</dd></div>}
                  <div><dt>Estado</dt><dd>{person.position
                    ? <span className="badge draft">En espera, puesto {person.position}</span>
                    : person.cancelledAt ? <><span className="badge cancelled">Cancelada</span> {person.cancelledAt}{person.selfCancelled && <><br />La liberó la propia persona</>}</>
                    : <span className="badge published">Activa</span>}</dd></div></>}
                </dl>
                {!limited && <section>
                  <h3>Otras actividades</h3>
                  {person.others.length === 0 ? <p className="hint">No se ha apuntado a ninguna otra.</p> : (
                    <ul>{person.others.map((o) => <li key={o.id}><span>{o.name}</span><span>{o.state}</span></li>)}</ul>
                  )}
                </section>}
                {!limited && editable && !person.cancelledAt && person.email && <PersonLink key={person.id} person={person} />}
                {!limited && editable && !person.cancelledAt && person.email && (
                  <div className="row-actions">
                    <button className="button secondary" type="button" onClick={() => { setNotice(null); setSide({ kind: 'edit', id: person.id }); }}>Corregir datos</button>
                    <button className="button destructive" type="button" disabled={pending} onClick={() => setCancelling(person)}>{person.position ? 'Quitar de la lista' : 'Cancelar plaza'}</button>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {canScan && (
        <div className="list-bar">
          <Link className="button bright" href={scan}><Icon name="qr" />Escanear QR</Link>
          {addable && <button className="button ghost" type="button" aria-label="Añadir persona" onClick={(e) => openSide({ kind: 'add' }, e.currentTarget)}><Icon name="plus" /></button>}
        </div>
      )}

      {closing && (
        <Dialog title={unmarked === 1 ? '¿Marcar que no ha venido?' : `¿Marcar que ${unmarked} personas no han venido?`} onClose={() => setClosing(false)}>
          <p>{unmarked === 1 ? 'Constará' : 'Constarán'} como «No asistió» y no {unmarked === 1 ? 'recibirá' : 'recibirán'} la petición de opinión. Si alguien llega tarde, puedes cambiarlo.</p>
          <button className="button" type="button" onClick={(e) => {
            e.currentTarget.closest('dialog')?.close();
            const expected = unmarked;
            act(() => markRestAbsent(eventId, expected), '', expected === 1 ? '1 persona marcada como que no ha venido.' : `${expected} personas marcadas como que no han venido.`);
          }}>Sí, marcar</button>
          <button className="button secondary" type="button" data-first onClick={(e) => e.currentTarget.closest('dialog')?.close()}>No, volver</button>
        </Dialog>
      )}

      <dialog ref={dialog} className="confirm" aria-labelledby="titulo-cancelar" onClose={() => setCancelling(null)}>
        {cancelling?.position && (
          <>
            <h2 id="titulo-cancelar">¿Quitar de la lista?</h2>
            <p><b>{cancelling.fullName}</b> perderá su puesto en la lista de espera de {eventName}. EventFlow no envía avisos: díselo tú.</p>
            <button className="button destructive solid" type="button" onClick={() => act(removeFromWaitlist, cancelling.id, `${cancelling.fullName} ya no está en la lista de espera.`)}>Sí, quitar de la lista</button>
            <button className="button secondary" type="button" data-first onClick={() => dialog.current?.close()}>No, volver</button>
          </>
        )}
        {cancelling && !cancelling.position && (
          <>
            <h2 id="titulo-cancelar">¿Cancelar esta plaza?</h2>
            <p><b>{cancelling.fullName}</b> perderá su plaza en {eventName} {first && !closed ? <>y pasará a <b>{first.fullName}</b>, la primera persona en espera</> : 'y quedará libre para otra persona'}. EventFlow no envía avisos: díselo tú.</p>
            <button className="button destructive solid" type="button" onClick={() => act(cancelRegistration, cancelling.id, `Plaza de ${cancelling.fullName} cancelada.`)}>Sí, cancelar la plaza</button>
            <button className="button secondary" type="button" data-first onClick={() => dialog.current?.close()}>No, volver</button>
          </>
        )}
      </dialog>
    </>
  );
}
