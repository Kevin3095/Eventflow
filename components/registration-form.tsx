'use client';

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import type { OtherLink } from '@/components/activity-form';
import { registerForEvent } from '@/app/(public)/actions';
import { EventPhoto } from '@/components/event-photo';
import { PrivateLink } from '@/components/private-link';
import { SeriesChoice } from '@/components/series-choice';
import type { Photo } from '@/lib/photo-options';
import type { RegistrationState, RegistrationValues } from '@/lib/event-options';
import type { Privacy } from '@/lib/privacy';
import type { DateChoice } from '@/lib/public-events';

type Props = {
  eventId: string; eventName: string; when: string; location: string; contact: string;
  centers: { id: string; name: string }[];
  /** Motivo por el que no se admiten inscripciones, si lo hay. */
  unavailable?: string;
  /** Está completa: se entra en la lista de espera, y cuántas personas hay ya. */
  waitlist?: { waiting: number; until: string };
  photo: Photo | null;
  /** Se envían correos de verdad. */
  mail: boolean;
  /** Se puede pedir que avisen de actividades nuevas. */
  announcements: boolean;
  privacy: Privacy;
  /** Calendario, cómo llegar y compartir: se ofrecen al confirmar. */
  links: ReactNode;
  /** Se repite: las fechas que se pueden elegir y las que salen marcadas. */
  dates?: DateChoice[]; chosen?: string[];
  /** Quien ha entrado en «Mis actividades» y tiene sus datos completos. */
  person?: { fullName: string; email: string; centerId: string; centerName: string } | null;
  /** Ya está apuntada: se enseña esto en vez del formulario, pero nunca en vez de la confirmación. */
  owned?: ReactNode;
  /** El enlace para apuntar a otra persona; en la página, el propio formulario cambia. */
  other?: OtherLink;
  /** En la ficha del mapa: el botón para volver a él, tras la confirmación. */
  inMap?: ReactNode;
  onDone?: () => void;
};

/** Marca de confirmación. */
export const Tick = () => (
  <svg className="tick" aria-hidden="true" width="72" height="72" viewBox="0 0 84 84">
    <circle cx="42" cy="42" r="40" />
    <path d="M24 43l13 13 24-27" pathLength="1" />
  </svg>
);

/** Puesto en la lista, en grande, junto a su título. */
export const Place = ({ number, children }: { number: number; children: ReactNode }) => (
  <div className="place-number"><b aria-hidden="true">{number}</b>{children}</div>
);

export const Waiting = ({ ahead, until, mail }: { ahead: number; until?: string; mail: boolean }) => (
  <>
    <p><b>Aún no tienes plaza.</b> {ahead === 0 ? 'Eres la siguiente persona.' : ahead === 1 ? 'Hay 1 persona delante.' : `Hay ${ahead} personas delante.`} Si te toca, la plaza será tuya y {mail ? 'te escribiremos' : 'lo verás en tu enlace'}.</p>
    {until && <p>La lista avanza sola hasta el {until}.</p>}
  </>
);

export function RegistrationForm({ eventId, eventName, when, location, contact, centers, unavailable, waitlist, photo, links, mail, announcements, privacy, dates, chosen: marked = [], person = null, owned, other: otherLink, inMap, onDone }: Props) {
  const [state, action, pending] = useActionState(registerForEvent, {} as RegistrationState);
  const errors = state.errors ?? {};
  const [picked, setChosen] = useState(marked);
  // Una fecha puede dejar de estar libre mientras se rellena el formulario.
  const chosen = picked.filter((id) => dates?.some((d) => d.id === id && d.open));
  const [other, setOther] = useState(false);
  const known = other ? null : person;
  const confirmation = useRef<HTMLElement>(null);
  // El formulario desaparece al terminar: se lleva el foco a la confirmación.
  const done = state.registered;
  const spam = 'Si no llega, mira en correo no deseado o cópialo aquí.';
  useEffect(() => {
    if (!done) return;
    confirmation.current?.focus();
    onDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Una vez por confirmación.
  }, [done]);

  // Va antes que `unavailable`: quien ocupa la última plaza también debe ver su confirmación.
  if (done) {
    const confirmAnnouncements = done.announcements && <p><b>Falta un paso para los avisos.</b> {mail ? 'Te hemos enviado otro correo: confirma en él que los quieres.' : 'Se confirman desde otro correo, pero aún no se envía ninguno.'}</p>;
    if (done.dates) {
      const seats = done.dates.filter((d) => !d.position).length;
      return (
        <section className={`joined ${seats ? '' : 'queued'}`} ref={confirmation} tabIndex={-1} aria-labelledby="confirmacion">
          {seats > 0 && <Tick />}
          <h2 id="confirmacion">{seats ? inMap ? 'Tienes plaza' : 'Estás dentro' : 'Estás en la lista'}</h2>
          <div className="joined-card">
            <h3>{eventName}</h3>
            <p>{location}</p>
            <ul className="joined-dates">{done.dates.map((d) => (
              <li key={d.url}><span>{d.when}<small>{d.position ? `En espera, puesto ${d.position}` : 'Tienes plaza'}</small></span><a href={d.url}>{d.position ? 'Ver mi puesto' : 'Ver mi plaza'}<span className="sr-only"> del {d.when}</span></a></li>
            ))}</ul>
            <p className="hint">A nombre de {done.email}</p>
          </div>
          <PrivateLink many url={done.dates.map((d) => `${d.when}: ${d.url}`).join('\n')} title={mail ? `Te hemos escrito a ${done.email}` : 'Guarda tus enlaces privados'}
            text={mail ? `En el correo tienes un enlace privado para cada fecha: puedes dejar una y seguir en las demás. ${spam}` : 'Hay uno para cada fecha: puedes dejar una y seguir en las demás. No se envían correos.'} />
          {confirmAnnouncements}
          {links}
          {inMap}
        </section>
      );
    }
    return (
      <section className={`joined ${done.position ? 'queued' : ''}`} ref={confirmation} tabIndex={-1} aria-labelledby="confirmacion">
        {done.position ? <Place number={done.position}><h2 id="confirmacion">{inMap ? 'Estás en la lista de espera' : 'Tu puesto en la lista'}<span className="sr-only">: {done.position}</span></h2></Place> : (
          <><Tick /><h2 id="confirmacion">{inMap ? 'Tienes plaza' : 'Estás dentro'}</h2></>
        )}
        <div className="joined-card">
          {photo && !inMap && <EventPhoto photo={{ ...photo, alt: '' }} sizes="(min-width: 56rem) 32rem, 100vw" />}
          <h3>{eventName}</h3>
          <p>{when}</p>
          <p>{location}</p>
          <p className="hint">{done.position ? 'A' : 'Plaza a'} nombre de {done.email}</p>
        </div>
        {done.position ? (
          <>
            <Waiting ahead={done.position - 1} until={waitlist?.until} mail={mail} />
            <PrivateLink url={done.url} title={mail ? `Te hemos escrito a ${done.email}` : 'Guarda tu enlace privado'}
              text={mail ? `En el correo tienes tu enlace privado para ver tu puesto o salir de la lista. ${spam}` : 'Entra de vez en cuando para ver si ya tienes plaza, o para salir de la lista. No se envían correos.'} />
            {confirmAnnouncements}
          </>
        ) : (
          <>
            <PrivateLink url={done.url} title={mail ? `Te hemos escrito a ${done.email}` : 'Guarda tu enlace privado'}
              text={mail ? `En el correo tienes tu enlace privado para ver o liberar tu plaza. ${spam}` : 'Con él puedes ver tu plaza o liberarla. No se envían correos.'} />
            {confirmAnnouncements}
            {links}
          </>
        )}
        {inMap}
      </section>
    );
  }
  if (owned) return owned;
  if (unavailable) return <p className="signup-closed" role="status">{unavailable}</p>;

  const bind = (name: keyof RegistrationValues) => ({
    id: name, name, required: true,
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });
  const field = (name: keyof RegistrationValues, label: string, control: ReactNode) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {control}
      {errors[name] && <p className="field-error" id={`${name}-error`}>{errors[name]}</p>}
    </div>
  );

  return (
    // `action` permite enviarlo aunque el JavaScript no haya cargado, sin exponer los datos en la URL.
    <form className="signup-form stack" action={action} onSubmit={(e) => {
      e.preventDefault(); // Evita que React vacíe el formulario si hay errores.
      const data = new FormData(e.currentTarget);
      startTransition(() => action(data));
    }}>
      {/* Con .bind() en lugar de este campo, Next 16.5.3 deja colgado el envío sin JavaScript. */}
      <input type="hidden" name="eventId" value={eventId} />
      {waitlist ? (
        <>
          <input type="hidden" name="waitlist" value="1" />
          <h2>Entra en la lista de espera</h2>
          <p>Ahora serías la {waitlist.waiting + 1}.ª persona. Si te toca, la plaza será tuya sin hacer nada más.</p>
        </>
      ) : <h2>Apúntate</h2>}
      {dates && <><input type="hidden" name="series" value="1" /><SeriesChoice dates={dates} chosen={chosen} onChange={setChosen} error={errors.dates} /></>}
      {known ? (
        <div className="known">
          <input type="hidden" name="fullName" value={known.fullName} /><input type="hidden" name="email" value={known.email} /><input type="hidden" name="workCenterId" value={known.centerId} />
          <p><b>{known.fullName}</b><br />{known.email}<br />{known.centerName}</p>
          <a href="/mis-actividades?ver=datos">Cambiar mis datos</a>
          {(['fullName', 'email', 'workCenterId'] as const).map((name) => errors[name] && <p key={name} className="field-error">{errors[name]}</p>)}
        </div>
      ) : <>
      {field('fullName', 'Nombre y apellidos', <input {...bind('fullName')} maxLength={120} autoComplete="name" />)}
      {field('email', 'Correo electrónico', <input {...bind('email')} type="email" maxLength={254} autoComplete="email" />)}
      {field('workCenterId', 'Centro de trabajo', (
        <select {...bind('workCenterId')} defaultValue="">
          <option value="" disabled>Elige tu centro</option>
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      ))}
      </>}
      {announcements && !known && (
        <label className="check soft"><input type="checkbox" name="announcements" value="1" />
          <span><b>Avisadme de las actividades nuevas</b><small>Opcional. Sin marcarlo te apuntas igual.</small></span></label>
      )}
      {!(privacy.name && privacy.email && privacy.months) && <p className="hint"><strong>Prototipo en pruebas: usa solo datos ficticios.</strong></p>}
      <details className="privacy">
        <summary>Cómo usamos tus datos</summary>
        <p><strong>Responsable:</strong> {privacy.name ?? 'pendiente de designar por la organización'}.</p>
        <p><strong>Finalidad:</strong> gestionar {waitlist && 'tu puesto en la lista de espera, '}tu inscripción y la asistencia a esta actividad.</p>
        <p><strong>Conservación:</strong> {privacy.months ? `${privacy.months} meses después de la actividad` : 'plazo pendiente de fijar por el responsable'}.</p>
        <p><strong>Derechos:</strong> acceso, rectificación, supresión, oposición, limitación y portabilidad. Contacto: {privacy.email ?? contact}.</p>
        <p><a href="/privacidad">Ver toda la información</a></p>
      </details>
      <div aria-live="polite">
        {!pending && state.errors && <p className="notice error">Revisa los campos marcados.</p>}
        {!pending && state.message && <p className="notice error">{state.message}</p>}
      </div>
      <button className="button" disabled={pending}>{pending ? 'Enviando…' : waitlist ? 'Entrar en la lista' : dates && chosen.length ? `Apuntarme a ${chosen.length === 1 ? '1 fecha' : `${chosen.length} fechas`}` : inMap ? 'Confirmar mi plaza' : 'Apuntarme'}</button>
      {dates && <p className="hint">{known ? '' : 'Sin crear una cuenta. '}Cada fecha se puede liberar por separado.</p>}
      {known && <a className="someone-else" href="?otra=1#inscripcion" {...otherLink} onClick={(e) => { if (otherLink?.onClick) return otherLink.onClick(e); e.preventDefault(); setOther(true); }}>Apuntar a otra persona</a>}
    </form>
  );
}
