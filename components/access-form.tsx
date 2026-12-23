'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { GRANTABLE_ROLES, type AccessState } from '@/lib/event-options';

type Props = {
  centers: { id: string; name: string; active: boolean }[];
  /** Si se indica, cambia un acceso; si no, crea uno nuevo. */
  person?: { fullName: string; role: string; centerIds: string[] };
  save: (data: FormData) => Promise<AccessState>;
  onSaved?: (state: AccessState, data: FormData) => void;
};

export function AccessForm({ centers, person, save, onSaved }: Props) {
  const [state, setState] = useState<AccessState>({});
  const [pending, startTransition] = useTransition();
  const errors = state.errors ?? {};
  const invalid = (name: keyof typeof errors) => ({
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });
  const error = (name: keyof typeof errors) => errors[name] && <p className="field-error" id={`${name}-error`}>{errors[name]}</p>;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); // Evita que React vacíe el formulario si hay errores.
    const data = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await save(data);
      setState(result);
      if (result.ok) onSaved?.(result, data);
    });
  }

  return (
    <form className="side-form stack" onSubmit={submit}>
      <div className="field">
        <label htmlFor="fullName">Nombre y apellidos</label>
        <input id="fullName" name="fullName" required maxLength={120} autoComplete="off" defaultValue={person?.fullName} {...invalid('fullName')} />
        {error('fullName')}
      </div>
      {!person && (
        <div className="field">
          <label htmlFor="email">Correo electrónico</label>
          <input id="email" name="email" type="email" required maxLength={254} autoComplete="off" {...invalid('email')} />
          {error('email')}
        </div>
      )}
      <fieldset className="choices" aria-describedby={errors.role && 'role-error'}>
        <legend>Qué podrá hacer</legend>
        {Object.entries(GRANTABLE_ROLES).map(([value, { label, can }]) => (
          <label key={value} className="choice">
            <input type="radio" name="role" value={value} required defaultChecked={person?.role === value} />
            <span>{label}<small>{can}</small></span>
          </label>
        ))}
        {error('role')}
      </fieldset>
      <fieldset className="checks" aria-describedby={errors.centers && 'centers-error'}>
        <legend>En qué centros</legend>
        {centers.map((c) => (
          <label key={c.id}>
            <input type="checkbox" name="centers" value={c.id}
              defaultChecked={person ? person.centerIds.includes(c.id) : centers.length === 1} />
            {c.name}{!c.active && ' (inactivo)'}
          </label>
        ))}
        {error('centers')}
      </fieldset>
      <div aria-live="polite">
        {!pending && state.message && <p className="notice error">{state.message}</p>}
        {!pending && person && state.ok && <p className="notice ok">Cambios guardados.</p>}
      </div>
      <button className="button" disabled={pending}>{person ? 'Guardar cambios' : 'Crear acceso'}</button>
    </form>
  );
}
