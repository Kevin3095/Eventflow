'use client';

import { useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from 'react';
import { addRegistration, cancelRegistration, setAttendance, updateRegistration } from '@/app/panel/eventos/[id]/inscritos/actions';
import { Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { PersonForm } from '@/components/person-form';
import { ATTENDANCE, initials, plain, type Attendance, type Person } from '@/lib/event-options';

type Props = {
  eventId: string; eventName: string; capacity: number; badge: ReactNode;
  /** Solo pasar lista: sin correos, fechas, cambios ni descarga. */
  limited: boolean;
  /** La actividad ha empezado: ya se puede marcar la asistencia. */
  started: boolean;
  /** El evento admite cambios (está publicado). */
  editable: boolean;
  centers: { id: string; name: string }[];
  people: Person[];
};
type View = 'all' | Attendance | 'cancelled';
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

// Se filtra en el navegador para que los nombres y correos buscados no queden en la URL.
export function RegistrationManager({ eventId, eventName, capacity, badge, limited, started, editable, centers, people }: Props) {
  const [shown, showAttendance] = useOptimistic(people, (list, change: { id: string; attendance: Attendance }) =>
    list.map((p) => (p.id === change.id ? { ...p, attendance: change.attendance } : p)));
  const [pending, startTransition] = useTransition();
  const [view, setView] = useState<View>('all');
  const [search, setSearch] = useState('');
  const [center, setCenter] = useState('');
  const [side, setSide] = useState<Side>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [cancelling, setCancelling] = useState<Person | null>(null);
  const sideTitle = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const active = shown.filter((p) => !p.cancelledAt);
  const count = (value: Attendance) => active.filter((p) => p.attendance === value).length;
  const [attended, absent, unmarked] = [count('attended'), count('absent'), count('pending')];
  const marked = attended + absent;
  const spots = Math.max(0, capacity - active.length);
  const canMark = editable && started;

  const views: [View, string, number][] = [
    ['all', 'Todas', active.length],
    ...(started ? [['pending', 'Sin marcar', unmarked], ['attended', 'Asistieron', attended], ['absent', 'No asistieron', absent]] as [View, string, number][] : []),
    ...(limited ? [] : [['cancelled', 'Canceladas', shown.length - active.length]] as [View, string, number][]),
  ];
  const inView = (p: Person) => (view === 'cancelled' ? p.cancelledAt : !p.cancelledAt && (view === 'all' || p.attendance === view));
  const term = plain(search.trim());
  const found = shown.filter((p) => inView(p) && (!center || p.centerName === center)
    && (plain(p.fullName).includes(term) || plain(p.email).includes(term)));
  const centerNames = [...new Set(people.map((p) => p.centerName))].sort((a, b) => a.localeCompare(b, 'es'));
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
  useEffect(() => { if (cancelling) dialog.current?.showModal(); }, [cancelling]);

  function open(next: NonNullable<Side>, from: HTMLElement) {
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

  function cancel(p: Person) {
    dialog.current?.close();
    startTransition(async () => {
      const { message } = await cancelRegistration(p.id);
      setNotice(message ? { ok: false, text: message } : { ok: true, text: `Plaza de ${p.fullName} cancelada.` });
      if (!message) setSide(null);
    });
  }

  return (
    <>
      <div className="heading people-heading">
        <h1>Inscritos en {eventName}</h1>
        <div className="row-actions">
          {!limited && people.length > 0 && (
            <a className="button secondary" href={`/panel/eventos/${eventId}/inscritos/csv`} download><Icon name="download" />Descargar lista<span className="wide-only"> (CSV)</span></a>
          )}
          {!limited && editable && spots > 0 && (
            <button className="button" type="button" onClick={(e) => open({ kind: 'add' }, e.currentTarget)}><Icon name="plus" />Añadir persona</button>
          )}
        </div>
      </div>
      {badge}
      {started && active.length > 0 ? (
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
      <div className={`occupancy wide ${started ? 'wide-only' : ''}`}>
        <p><b>{active.length} de {capacity} plazas ocupadas</b></p>
        <Occupancy taken={active.length} capacity={capacity} />
        {!limited && editable && spots === 0 && <p className="hint">Completo. Para añadir a alguien, libera una plaza.</p>}
      </div>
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
                <table className="events">
                  <thead>
                    <tr>
                      <th scope="col">Persona</th><th scope="col">Centro de trabajo</th>
                      <th scope="col">{view === 'cancelled' ? 'Cancelada' : started || limited ? 'Asistencia' : 'Fecha de inscripción'}</th>
                      <th scope="col"><span className="sr-only">Ficha</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {found.map((p) => (
                      <tr key={p.id} className={person?.id === p.id ? 'selected' : undefined}>
                        <td>
                          <div className="with-tile">
                            <span className="avatar" aria-hidden="true">{initials(p.fullName)}</span>
                            <div>{p.fullName}{!limited && <span className="email">{p.email}</span>}</div>
                          </div>
                        </td>
                        <td>{p.centerName}</td>
                        <td>{p.cancelledAt ? <><span className="mobile-only">Cancelada: </span>{p.cancelledAt}</>
                          : canMark ? <AttendanceButtons person={p} onMark={(value) => mark(p, value)} />
                            : started ? ATTENDANCE[p.attendance]
                              : limited ? 'Aún no ha empezado'
                              : <><span className="mobile-only">Inscripción: </span>{p.createdAt}</>}</td>
                        <td><button className="text-button" type="button" onClick={(e) => open({ kind: 'person', id: p.id }, e.currentTarget)}>
                          Ficha<span className="sr-only"> de {p.fullName}</span></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
            {side.kind === 'add' && (
              <PersonForm key="add" centers={centers} save={(data) => addRegistration(eventId, data)} onSaved={(name, another) => {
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
                {editable && !person.cancelledAt && (
                  <section>
                    <h3>Asistencia</h3>
                    {started ? (
                      <>
                        <AttendanceButtons person={person} onMark={(value) => mark(person, value)} />
                        {person.attendance !== 'pending' && (
                          <button className="text-button" type="button" onClick={() => mark(person, 'pending')}>Dejar sin marcar</button>
                        )}
                      </>
                    ) : <p className="hint">Se marca cuando empiece la actividad.</p>}
                  </section>
                )}
                <dl>
                  <div><dt>Centro de trabajo</dt><dd>{person.centerName}</dd></div>
                  {!limited && <><div><dt>Se inscribió</dt><dd>{person.createdAt}</dd></div>
                  <div><dt>Estado</dt><dd>{person.cancelledAt
                    ? <><span className="badge cancelled">Cancelada</span> {person.cancelledAt}</>
                    : <span className="badge published">Activa</span>}</dd></div></>}
                </dl>
                {!limited && <section>
                  <h3>Otras actividades</h3>
                  {person.others.length === 0 ? <p className="hint">No se ha apuntado a ninguna otra.</p> : (
                    <ul>{person.others.map((o) => <li key={o.id}><span>{o.name}</span><span>{o.state}</span></li>)}</ul>
                  )}
                </section>}
                {!limited && editable && !person.cancelledAt && (
                  <div className="row-actions">
                    <button className="button secondary" type="button" onClick={() => { setNotice(null); setSide({ kind: 'edit', id: person.id }); }}>Corregir datos</button>
                    <button className="button destructive" type="button" disabled={pending} onClick={() => setCancelling(person)}>Cancelar plaza</button>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      <dialog ref={dialog} className="confirm" aria-labelledby="titulo-cancelar" onClose={() => setCancelling(null)}>
        {cancelling && (
          <>
            <h2 id="titulo-cancelar">¿Cancelar esta plaza?</h2>
            <p><b>{cancelling.fullName}</b> perderá su plaza en {eventName} y quedará libre para otra persona. EventFlow no envía avisos: díselo tú.</p>
            <button className="button destructive solid" type="button" onClick={() => cancel(cancelling)}>Sí, cancelar la plaza</button>
            <button className="button secondary" type="button" autoFocus onClick={() => dialog.current?.close()}>No, volver</button>
          </>
        )}
      </dialog>
    </>
  );
}
