'use client';

import type { MouseEvent, ReactNode } from 'react';
import { EventLinks } from '@/components/event-links';
import { RegistrationForm } from '@/components/registration-form';
import type { Activity } from '@/lib/activity';

export const UNAVAILABLE = {
  open: undefined,
  soon: undefined, // Tiene su propio aviso, con la fecha de apertura.
  full: 'Este evento está completo.',
  closed: 'El plazo de inscripción ha terminado.',
  past: 'Esta actividad ya se ha celebrado.',
  cancelled: 'Este evento se ha cancelado y no admite inscripciones.',
};
/** El enlace para apuntar a otra persona, con la cuenta abierta. */
export type OtherLink = { href: string; onClick?: (e: MouseEvent) => void };

/** Aún no está abierta: desde cuándo lo estará. */
export const Soon = ({ activity: a }: { activity: Activity }) => (
  <div className="signup-soon" role="status">
    <h2>Aún no está abierta</h2>
    <p>Podrás apuntarte desde el {a.opens}. Hay {a.spots === 1 ? '1 plaza' : `${a.spots} plazas`}.</p>
  </div>
);

/** Quien ha entrado en «Mis actividades» ya está en ella. */
export function Mine({ activity: a, other }: { activity: Activity; other: OtherLink }) {
  return (
    <div className="signup-soon" role="status">
      <h2>{a.mine!.active ? 'Ya tienes plaza' : 'Ya estás en la lista'}</h2>
      <p>{a.mine!.active ? 'A nombre de' : `Puesto ${a.mine!.place}, a nombre de`} {a.form.person!.fullName}.</p>
      <div className="row-actions">
        <a className="button" href={a.mine!.href}>{a.mine!.active ? 'Ver mi plaza' : 'Ver mi puesto'}</a>
        {(a.availability === 'open' || a.waitlist) && <a {...other}>Apuntar a otra persona</a>}
      </div>
    </div>
  );
}

export const HowWaiting = ({ mail }: { mail: boolean }) => (
  <ol>
    <li>Te apuntas y ves qué puesto tienes.</li>
    <li>Si alguien deja su plaza, pasa a ser de la primera persona de la lista.</li>
    <li>{mail ? 'Te escribiremos si te toca. En tu enlace privado puedes ver tu puesto o salir de la lista.' : 'En tu enlace privado puedes mirar cuando quieras si ya tienes plaza, o salir de la lista.'}</li>
  </ol>
);

/** El formulario para apuntarse o entrar en la lista de espera, igual en la página y en el mapa. */
export function ActivityForm({ activity: a, other, inMap, onDone }: { activity: Activity; other: OtherLink;
  /** En la ficha del mapa: el botón para volver a él, tras la confirmación. */
  inMap?: ReactNode; onDone?: () => void }) {
  const { contact, centers, mail, announcements, privacy, person, until } = a.form;
  const shared = { eventId: a.id, eventName: a.name, when: a.when, location: a.location, photo: a.photo, contact, centers, mail, announcements, privacy, person, links: a.links && <EventLinks data={a.links} />, other, inMap, onDone };
  // La clave no cambia al actualizar las plazas: lo escrito y la confirmación se conservan.
  if (a.dates) return <RegistrationForm key={a.seriesId} {...shared} dates={a.dates} chosen={a.chosen} />;
  return <RegistrationForm key={`${a.id}${Boolean(person)}`} {...shared} owned={a.mine && <Mine activity={a} other={other} />} unavailable={a.waitlist ? undefined : UNAVAILABLE[a.availability]}
    waitlist={a.waitlist ? { waiting: a.waiting, until } : undefined} />;
}
