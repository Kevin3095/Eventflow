'use client';

import { startTransition, useActionState, type ReactNode } from 'react';
import { saveEvent } from '@/app/panel/actions';
import { CATEGORIES, type Center, type EventStatus, type EventValues, type FormState } from '@/lib/event-options';

type Props = { centers: Center[]; event?: EventValues & { id: string; status: EventStatus } };

export function EventForm({ centers, event }: Props) {
  const [state, action, pending] = useActionState(saveEvent.bind(null, event?.id ?? null), {} as FormState);
  const errors = state.errors ?? {};
  const locked = event?.status === 'cancelled';
  const draft = !event || event.status === 'draft';

  // Atributos comunes: valor inicial y relación accesible con su error o ayuda.
  const bind = (name: keyof EventValues, hint = false) => ({
    id: name, name, defaultValue: event?.[name] ?? '', required: name !== 'description',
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

  return (
    <form className="card" onSubmit={(e) => {
      e.preventDefault(); // Evita que React vacíe el formulario si hay errores.
      const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
      startTransition(() => action(data));
    }}>
      <fieldset disabled={locked} className="stack">
        <legend className="sr-only">Datos del evento</legend>
        <h2>Qué es</h2>
        {field('name', 'Nombre', <input {...bind('name')} maxLength={150} />)}
        {field('description', 'Descripción (opcional)', <textarea {...bind('description')} rows={4} maxLength={4000} />)}
        <div className="columns">
          {field('category', 'Categoría', (
            <select {...bind('category')}>
              <option value="" disabled>Elige una categoría</option>
              {Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          ))}
          {field('centerId', 'Centro organizador', (
            <select {...bind('centerId')} defaultValue={event?.centerId ?? (centers.length === 1 ? centers[0].id : '')}>
              <option value="" disabled>Elige un centro</option>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          ))}
        </div>
        <h2>Dónde y con quién</h2>
        <div className="columns">
          {field('location', 'Ubicación', <input {...bind('location')} maxLength={200} />)}
          {field('contact', 'Contacto', <input {...bind('contact', true)} maxLength={200} />,
            'Será público. Usa un buzón genérico, no un dato personal.')}
        </div>
        <h2>Cuándo y cuántas plazas</h2>
        <div className="columns">
          {field('startsAt', 'Inicio', <input type="datetime-local" {...bind('startsAt')} />)}
          {field('endsAt', 'Fin', <input type="datetime-local" {...bind('endsAt')} />)}
          {field('registrationDeadline', 'Límite de inscripción', <input type="datetime-local" {...bind('registrationDeadline', true)} />,
            'Hora peninsular española.')}
          {field('capacity', 'Capacidad', <input type="number" min={1} max={99999} inputMode="numeric" {...bind('capacity')} />)}
        </div>
      </fieldset>
      <div aria-live="polite">
        {!pending && state.errors && <p className="notice error">Revisa los campos marcados.</p>}
        {!pending && state.message && <p className={`notice ${state.ok ? 'ok' : 'error'}`}>{state.message}</p>}
      </div>
      {!locked && (
        <div className="buttons">
          <button className={`button ${draft ? 'secondary' : ''}`} name="intent" value="save" disabled={pending}>
            {draft ? 'Guardar borrador' : 'Guardar cambios'}
          </button>
          {draft && <button className="button" name="intent" value="publish" disabled={pending}>Publicar</button>}
        </div>
      )}
    </form>
  );
}
