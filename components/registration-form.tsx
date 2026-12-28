'use client';

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from 'react';
import { registerForEvent } from '@/app/(public)/actions';
import { EventPhoto } from '@/components/event-photo';
import { PrivateLink } from '@/components/private-link';
import type { Photo } from '@/lib/photo-options';
import type { RegistrationState, RegistrationValues } from '@/lib/event-options';
import type { Privacy } from '@/lib/privacy';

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

export function RegistrationForm({ eventId, eventName, when, location, contact, centers, unavailable, waitlist, photo, links, mail, announcements, privacy }: Props) {
  const [state, action, pending] = useActionState(registerForEvent, {} as RegistrationState);
  const errors = state.errors ?? {};
  const confirmation = useRef<HTMLElement>(null);
  // El formulario desaparece al terminar: se lleva el foco a la confirmación.
  const done = state.registered;
  const spam = 'Si no llega, mira en correo no deseado o cópialo aquí.';
  useEffect(() => { if (done) confirmation.current?.focus(); }, [done]);

  // Va antes que `unavailable`: quien ocupa la última plaza también debe ver su confirmación.
  if (done) {
    const confirmAnnouncements = done.announcements && <p><b>Falta un paso para los avisos.</b> {mail ? 'Te hemos enviado otro correo: confirma en él que los quieres.' : 'Se confirman desde otro correo, pero aún no se envía ninguno.'}</p>;
    return (
      <section className={`joined ${done.position ? 'queued' : ''}`} ref={confirmation} tabIndex={-1} aria-labelledby="confirmacion">
        {done.position ? <Place number={done.position}><h2 id="confirmacion">Tu puesto en la lista<span className="sr-only">: {done.position}</span></h2></Place> : (
          <><Tick /><h2 id="confirmacion">Estás dentro</h2></>
        )}
        <div className="joined-card">
          {photo && <EventPhoto photo={{ ...photo, alt: '' }} sizes="(min-width: 56rem) 32rem, 100vw" />}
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
      </section>
    );
  }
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
      {field('fullName', 'Nombre y apellidos', <input {...bind('fullName')} maxLength={120} autoComplete="name" />)}
      {field('email', 'Correo electrónico', <input {...bind('email')} type="email" maxLength={254} autoComplete="email" />)}
      {field('workCenterId', 'Centro de trabajo', (
        <select {...bind('workCenterId')} defaultValue="">
          <option value="" disabled>Elige tu centro</option>
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      ))}
      {announcements && (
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
      <button className="button" disabled={pending}>{pending ? 'Enviando…' : waitlist ? 'Entrar en la lista' : 'Apuntarme'}</button>
    </form>
  );
}
