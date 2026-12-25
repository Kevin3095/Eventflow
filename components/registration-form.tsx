'use client';

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from 'react';
import { registerForEvent } from '@/app/(public)/actions';
import { EventPhoto } from '@/components/event-photo';
import type { Photo } from '@/lib/photo-options';
import type { RegistrationState, RegistrationValues } from '@/lib/event-options';

type Props = {
  eventId: string; eventName: string; when: string; location: string; contact: string;
  centers: { id: string; name: string }[];
  /** Motivo por el que no se admiten inscripciones, si lo hay. */
  unavailable?: string;
  photo: Photo | null;
  /** Calendario, cómo llegar y compartir: se ofrecen al confirmar. */
  links: ReactNode;
};

export function RegistrationForm({ eventId, eventName, when, location, contact, centers, unavailable, photo, links }: Props) {
  const [state, action, pending] = useActionState(registerForEvent, {} as RegistrationState);
  const errors = state.errors ?? {};
  const confirmation = useRef<HTMLElement>(null);
  // El formulario desaparece al terminar: se lleva el foco a la confirmación.
  useEffect(() => { if (state.registeredEmail) confirmation.current?.focus(); }, [state.registeredEmail]);

  // Va antes que `unavailable`: quien ocupa la última plaza también debe ver su confirmación.
  if (state.registeredEmail) {
    return (
      <section className="joined" ref={confirmation} tabIndex={-1} aria-labelledby="confirmacion">
        <svg aria-hidden="true" width="72" height="72" viewBox="0 0 84 84">
          <circle cx="42" cy="42" r="40" />
          <path d="M24 43l13 13 24-27" pathLength="1" />
        </svg>
        <h2 id="confirmacion">Estás dentro</h2>
        <div className="joined-card">
          {photo && <EventPhoto photo={{ ...photo, alt: '' }} sizes="(min-width: 56rem) 32rem, 100vw" />}
          <h3>{eventName}</h3>
          <p>{when}</p>
          <p>{location}</p>
          <p className="hint">Plaza a nombre de {state.registeredEmail}</p>
        </div>
        <p>No se envían correos: guárdala en tu calendario. Para liberar tu plaza, contacta con {contact}.</p>
        {links}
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
      <h2>Apúntate</h2>
      {field('fullName', 'Nombre y apellidos', <input {...bind('fullName')} maxLength={120} autoComplete="name" />)}
      {field('email', 'Correo electrónico', <input {...bind('email')} type="email" maxLength={254} autoComplete="email" />)}
      {field('workCenterId', 'Centro de trabajo', (
        <select {...bind('workCenterId')} defaultValue="">
          <option value="" disabled>Elige tu centro</option>
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      ))}
      <p className="hint"><strong>Prototipo en pruebas: usa solo datos ficticios.</strong></p>
      <details className="privacy">
        <summary>Cómo usamos tus datos</summary>
        <p><strong>Responsable:</strong> pendiente de designar por la organización.</p>
        <p><strong>Finalidad:</strong> gestionar tu inscripción y la asistencia a esta actividad.</p>
        <p><strong>Conservación:</strong> plazo pendiente de fijar por el responsable.</p>
        <p><strong>Derechos:</strong> acceso, rectificación, supresión, oposición, limitación y portabilidad. Contacto: {contact}.</p>
      </details>
      <div aria-live="polite">
        {!pending && state.errors && <p className="notice error">Revisa los campos marcados.</p>}
        {!pending && state.message && <p className="notice error">{state.message}</p>}
      </div>
      <button className="button" disabled={pending}>{pending ? 'Enviando…' : 'Apuntarme'}</button>
    </form>
  );
}
