'use client';

import { useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import type { Person, RegistrationState, RegistrationValues } from '@/lib/event-options';

type Props = {
  centers: { id: string; name: string }[];
  /** Si se indica, corrige sus datos; si no, añade a alguien nuevo. */
  person?: Person;
  save: (data: FormData) => Promise<RegistrationState>;
  /** Devuelve `true` si el formulario debe seguir abierto para añadir a otra persona. */
  onSaved: (name: string, another: boolean) => boolean;
  /** Se envían correos de verdad. */
  mail?: boolean;
};

export function PersonForm({ centers, person, save, onSaved, mail = false }: Props) {
  const [state, setState] = useState<RegistrationState>({});
  const [added, setAdded] = useState('');
  const [pending, startTransition] = useTransition();
  const nameInput = useRef<HTMLInputElement>(null);
  const errors = state.errors ?? {};
  // Un centro que ya no está activo se puede conservar.
  const options = person && !centers.some((c) => c.id === person.centerId)
    ? [{ id: person.centerId, name: person.centerName }, ...centers] : centers;

  const bind = (name: keyof RegistrationValues) => ({
    id: name, name, required: true, autoComplete: 'off',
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

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
    const name = String(data.get('fullName')).trim();
    startTransition(async () => {
      const result = await save(data);
      setState(result);
      setAdded('');
      if (result.errors || result.message || !onSaved(name, data.get('intent') === 'another')) return;
      form.reset();
      setAdded(name);
      nameInput.current?.focus();
    });
  }

  return (
    <form className="side-form stack" onSubmit={submit}>
      {field('fullName', 'Nombre y apellidos',
        <input {...bind('fullName')} ref={nameInput} maxLength={120} defaultValue={person?.fullName} />)}
      {!person && field('email', 'Correo electrónico', <input {...bind('email')} type="email" maxLength={254} />)}
      {field('workCenterId', 'Centro de trabajo', (
        <select {...bind('workCenterId')} defaultValue={person?.centerId ?? ''}>
          <option value="" disabled>Elige un centro</option>
          {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      ))}
      <p className="hint">{person
        ? 'El correo no se puede cambiar. Si está mal, cancela la plaza y vuelve a añadir a la persona.'
        : mail ? 'Le enviaremos un correo con su enlace privado.' : 'Avisa a la persona de que la apuntas. EventFlow no envía correos.'}</p>
      <div aria-live="polite">
        {!pending && state.message && <p className="notice error">{state.message}</p>}
        {!pending && added && <p className="notice ok">{added} ya está en la lista.</p>}
      </div>
      <button className="button" disabled={pending}>{person ? 'Guardar cambios' : 'Añadir a la lista'}</button>
      {!person && <button className="button secondary" name="intent" value="another" disabled={pending}>Añadir y seguir con otra</button>}
    </form>
  );
}
