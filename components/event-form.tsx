'use client';

import Link from 'next/link';
import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from 'react';
import { saveEvent } from '@/app/panel/actions';
import { EventActions } from '@/components/event-actions';
import { ClashCheck } from '@/components/clash-check';
import { EventCard } from '@/components/event-card';
import { PlaceCheck } from '@/components/place-check';
import { PhotoField } from '@/components/photo-field';
import { CATEGORIES, formatMoment, fromMadrid, LEVELS, type Category, type Center, type EventValues, type FormState, type Sport } from '@/lib/event-options';
import type { EventDetail } from '@/lib/events';
import type { ReminderSettings } from '@/lib/notices';
import type { Photo } from '@/lib/photo-options';

type Props = { centers: Center[]; sports: Sport[]; event?: EventDetail; canFeature?: boolean; featured?: { id: string; name: string } | null;
  /** Valores de partida de un evento nuevo. */
  initial?: Partial<EventValues>;
  /** Los correos se envían de verdad. */
  mails?: boolean;
  reminders: ReminderSettings; reviews: ReminderSettings;
};
const OPTIONAL: (keyof EventValues)[] = ['description', 'sportId', 'level', 'whatToBring', 'rules', 'registrationOpensAt', 'mapPlace'];

export function EventForm({ centers, sports, event, canFeature = false, featured = null, initial, mails = false, reminders, reviews }: Props) {
  const [state, action, pending] = useActionState(saveEvent.bind(null, event?.id ?? null), {} as FormState);
  const onlyCenter = centers.length === 1 ? centers[0].id : '';
  /** Lo escrito hasta ahora, para la muestra de la tarjeta. */
  const [live, setLive] = useState<Partial<EventValues>>(event ?? { centerId: onlyCenter, ...initial });
  const [photo, setPhoto] = useState<Photo | null>(event?.photoId ? {
    id: event.photoId, width: event.photoWidth!, height: event.photoHeight!, alt: event.photoAlt, x: Number(event.photoX), y: Number(event.photoY),
  } : null);
  const [uploading, setUploading] = useState(false);
  const errors = state.errors ?? {};
  const locked = event?.status === 'cancelled' || event?.archived;
  const draft = !event || event.status === 'draft';

  // Atributos comunes: valor inicial y relación accesible con su error o ayuda.
  const bind = (name: keyof EventValues, hint = false) => ({
    id: name, name, defaultValue: event?.[name] ?? initial?.[name] ?? '', required: !OPTIONAL.includes(name),
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : hint ? `${name}-hint` : undefined,
  });
  const field = (name: keyof EventValues, label: string, control: ReactNode, hint?: string) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {control}
      {errors[name] ? <p className="field-error" id={`${name}-error`}>{errors[name]}</p>
        : hint && <p className="hint" id={`${name}-hint`}>{hint}</p>}
    </div>
  );
  const follow = (e: FormEvent<HTMLFormElement>) => setLive(Object.fromEntries(new FormData(e.currentTarget)) as Partial<EventValues>);

  const capacity = Math.max(Math.trunc(Number(live.capacity)) || 0, 0);
  const spots = Math.max(capacity - (event?.registrations ?? 0), 0);
  const opensAt = fromMadrid(live.registrationOpensAt ?? '');
  // La hora se calcula como texto, sin zona: el día antes de la fecha escrita.
  const reminderDay = Date.parse(`${live.startsAt ?? ''}Z`) - 864e5;
  const reminderAt = Number.isNaN(reminderDay) ? null : fromMadrid(`${new Date(reminderDay).toISOString().slice(0, 10)}T${reminders.time}`);
  const joined = event?.status === 'published' && !event.started ? event.registrations + event.waiting : 0;
  const told = joined > 0 && (['startsAt', 'endsAt', 'location', 'centerId'] as const).some((f) => live[f] !== undefined && live[f]!.trim() !== event![f]);

  return (
    <div className="event-editor">
      <form onChange={follow} onSubmit={(e) => {
        e.preventDefault(); // Evita que React vacíe el formulario si hay errores.
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(data));
      }}>
        <fieldset disabled={locked}>
          <legend className="sr-only">Datos del evento</legend>
          <section className="card stack">
            <h2>Qué es</h2>
            {field('name', 'Nombre', <input {...bind('name')} maxLength={150} />)}
            <div className="columns">
              {field('category', 'Categoría', (
                <select {...bind('category')}>
                  <option value="" disabled>Elige una categoría</option>
                  {Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              ))}
              {live.category === 'deporte' && field('sportId', 'Deporte (opcional)', (
                <select {...bind('sportId')}>
                  <option value="">Sin indicar</option>
                  {sports.map((s) => <option key={s.id} value={s.id}>{s.name}{!s.active && ' (desactivado)'}</option>)}
                </select>
              ))}
              {field('level', 'Nivel (opcional)', (
                <select {...bind('level')}>
                  <option value="">Sin indicar</option>
                  {Object.entries(LEVELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              ))}
            </div>
            {field('description', 'Descripción (opcional)', <textarea {...bind('description')} rows={4} maxLength={4000} />)}
          </section>
          <section className="card stack">
            {photo && (
              <>
                <input type="hidden" name="photoId" value={photo.id} />
                <input type="hidden" name="photoX" value={photo.x} />
                <input type="hidden" name="photoY" value={photo.y} />
              </>
            )}
            <PhotoField photo={photo} onChange={setPhoto} busy={uploading} onBusy={setUploading} error={errors.photoId}>
              {field('photoAlt', 'Describe la foto', <input key={photo?.id} {...bind('photoAlt', true)} defaultValue={photo?.alt} maxLength={300} />,
                'La oirán las personas que no pueden verla.')}
            </PhotoField>
          </section>
          <section className="card stack">
            <h2>Dónde y con quién</h2>
            <div className="columns">
              {field('location', 'Ubicación', <input {...bind('location')} maxLength={200} />)}
              {field('centerId', 'Centro organizador', (
                <select {...bind('centerId')} defaultValue={event?.centerId ?? onlyCenter}>
                  <option value="" disabled>Elige un centro</option>
                  {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              ))}
            </div>
            <div>
              {field('mapPlace', 'Enlace de Google Maps o dirección (opcional)', <input {...bind('mapPlace', true)} maxLength={1000} />,
                'En Google Maps: Compartir → Copiar enlace, y pégalo aquí.')}
              {!locked && !errors.mapPlace && <PlaceCheck place={live.mapPlace ?? ''} saved={event} />}
            </div>
            {field('contact', 'Contacto', <input {...bind('contact', true)} maxLength={200} />,
              'Será público. Usa un buzón genérico, no un dato personal.')}
          </section>
          <section className="card stack">
            <div>
              <h2>Qué llevar y normas</h2>
              <p className="hint">Una cosa en cada línea. Lo que dejes vacío no aparece en la página pública.</p>
            </div>
            <div className="columns">
              {field('whatToBring', 'Qué llevar (opcional)', <textarea {...bind('whatToBring')} rows={4} maxLength={2500} />)}
              {field('rules', 'Normas (opcional)', <textarea {...bind('rules')} rows={4} maxLength={2500} />)}
            </div>
          </section>
          <section className="card stack">
            <div>
              <h2>Cuándo y cuántas plazas</h2>
              <p className="hint">Hora peninsular española.</p>
            </div>
            <div className="columns pairwise">
              {field('startsAt', 'Inicio', <input type="datetime-local" {...bind('startsAt')} />)}
              {field('endsAt', 'Fin', <input type="datetime-local" {...bind('endsAt')} />)}
              {field('registrationOpensAt', 'La inscripción se abre (opcional)', <input type="datetime-local" {...bind('registrationOpensAt', true)} />,
                'Si lo dejas vacío, se abre al publicar.')}
              {field('registrationDeadline', 'La inscripción se cierra', <input type="datetime-local" {...bind('registrationDeadline')} />)}
              {field('capacity', 'Capacidad', <input type="number" min={1} max={99999} inputMode="numeric" {...bind('capacity')} />)}
            </div>
            {!locked && !event?.past && <ClashCheck centerId={live.centerId ?? ''} location={live.location ?? ''} startsAt={live.startsAt ?? ''} endsAt={live.endsAt ?? ''} except={event?.id} />}
          </section>
          <section className="card stack">
            <h2>Avisos</h2>
            <label className="check">
              <input type="checkbox" name="sendReminder" value="1" defaultChecked={(event ?? initial)?.sendReminder !== ''} />
              <span><b>Enviar recordatorio</b><small>{!reminders.enabled ? 'Ahora no sale ninguno: la administración general los ha quitado para todos los centros.'
                : reminderAt ? `El ${formatMoment(reminderAt)}, a quienes tengan plaza.` : `El día antes a las ${reminders.time}, a quienes tengan plaza.`}</small></span>
            </label>
            <label className="check">
              <input type="checkbox" name="askReview" value="1" defaultChecked={(event ?? initial)?.askReview !== ''} />
              <span><b>Pedir opinión</b><small>{!reviews.enabled ? 'Ahora no se pide: la administración general lo ha quitado para todos los centros.'
                : `El día después a las ${reviews.time}, solo a quienes consten como que han venido.`}</small></span>
            </label>
          </section>
        </fieldset>
        <div aria-live="polite">
          {!pending && state.errors && <p className="notice error">Revisa los campos marcados.</p>}
          {!pending && state.message && <p className={`notice ${state.ok ? 'ok' : 'error'}`}><span>{state.message}</span>{state.published && event && <> <Link href={`/panel/eventos/${event.id}/anunciar`}>Anunciar la actividad</Link></>}</p>}
        </div>
        <div aria-live="polite">
          {told && <p className={`notice ${mails ? '' : 'warning'}`}>{joined === 1 ? 'La persona apuntada no pierde su sitio.' : `Las ${joined} personas apuntadas o en espera no pierden su sitio.`} {mails ? 'Al guardar, avisaremos por correo del cambio.' : 'EventFlow aún no puede enviar correos: avisa tú del cambio.'}</p>}
        </div>
        {!locked && (
          <div className="row-actions">
            <button className={`button ${draft ? 'secondary' : ''}`} name="intent" value="save" disabled={pending || uploading}>
              {draft ? 'Guardar borrador' : 'Guardar cambios'}
            </button>
            {draft && <button className="button" name="intent" value="publish" disabled={pending || uploading}>Publicar</button>}
          </div>
        )}
      </form>
      <div className="event-aside">
        {!event?.archived && (
          // Repite lo que ya dice el formulario: para los lectores de pantalla sobra.
          <div aria-hidden="true">
            <h2>Así se verá en la web</h2>
            <div className="event-card">
              <EventCard name={live.name || 'Nombre del evento'} category={(live.category || 'otro') as Category}
                sportName={(live.category === 'deporte' && sports.find((s) => s.id === live.sportId)?.name) || null}
                centerName={centers.find((c) => c.id === live.centerId)?.name ?? 'Centro organizador'}
                startsAt={fromMadrid(live.startsAt ?? '')} capacity={capacity} spots={spots} photo={photo && { ...photo, alt: '' }}
                availability={event?.status === 'cancelled' ? 'cancelled' : event?.past ? 'past' : capacity && !spots ? 'full'
                  : opensAt && opensAt.getTime() > Date.now() ? 'soon' : 'open'} />
            </div>
          </div>
        )}
        {event && <EventActions event={event} mails={mails} canFeature={canFeature} featured={featured} />}
      </div>
    </div>
  );
}
