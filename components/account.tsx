'use client';

import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { changeAnnouncements, deleteAccount, leaveAccount, requestLink, saveOwnDetails, type DetailsState, type LoginState } from '@/app/(public)/mis-actividades/actions';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icon';
import { list } from '@/lib/event-options';

export function LoginRequest({ mail }: { mail: boolean }) {
  const [state, action, pending] = useActionState(requestLink, {} as LoginState);
  const done = useRef<HTMLElement>(null);
  useEffect(() => { if (state.email) done.current?.focus(); }, [state]);
  if (state.email) {
    return (
      <section className="notices-done" ref={done} tabIndex={-1} aria-labelledby="enviado">
        <h2 id="enviado">Mira tu correo</h2>
        {mail ? <p>Hemos enviado un enlace a <b>{state.email}</b>. Sirve una vez, durante una hora. Si no llega, mira en correo no deseado.</p>
          : <p><b>Los correos aún no se envían.</b> El enlace se ha guardado en el ordenador de EventFlow.</p>}
      </section>
    );
  }
  return (
    <form className="stack" action={action} onSubmit={(e) => {
      e.preventDefault(); // Evita que React vacíe el formulario si hay errores.
      const data = new FormData(e.currentTarget);
      startTransition(() => action(data));
    }}>
      <div className="field">
        <label htmlFor="email">Correo electrónico</label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? 'email-error' : undefined} />
        {!pending && state.error && <p className="field-error" id="email-error" role="alert">{state.error}</p>}
      </div>
      <button className="button" disabled={pending}>{pending ? 'Enviando…' : 'Enviarme el enlace'}</button>
    </form>
  );
}

type Details = { email: string; fullName: string; centerId: string | null; centerName: string | null; announcements: string[] };

export function AccountDetails({ person, centers, announcements }: {
  person: Details; centers: { id: string; name: string }[];
  /** Se pueden pedir avisos de actividades nuevas. */
  announcements: boolean;
}) {
  const [state, action, pending] = useActionState(saveOwnDetails, {} as DetailsState);
  const errors = state.errors ?? {};
  const attrs = (name: 'fullName' | 'centerId') => ({ id: name, name, required: true, 'aria-invalid': errors[name] ? true : undefined, 'aria-describedby': errors[name] ? `${name}-error` : undefined });
  const gone = person.centerId && !centers.some((c) => c.id === person.centerId);
  return (
    <div className="account-details">
      <form className="card stack" action={action} onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}>
        <div className="field">
          <label htmlFor="fullName">Nombre y apellidos</label>
          <input {...attrs('fullName')} maxLength={120} autoComplete="name" defaultValue={person.fullName} />
          {errors.fullName && <p className="field-error" id="fullName-error">{errors.fullName}</p>}
        </div>
        <div className="field">
          <label htmlFor="centerId">Centro de trabajo</label>
          <select {...attrs('centerId')} defaultValue={person.centerId ?? ''}>
            <option value="" disabled>Elige tu centro</option>
            {gone && <option value={person.centerId!}>{person.centerName}</option>}
            {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {errors.centerId && <p className="field-error" id="centerId-error">{errors.centerId}</p>}
        </div>
        <div>
          <b>Correo</b><p>{person.email}</p>
          <p className="hint">Es lo que te identifica. Para usar otro, entra con él.</p>
        </div>
        <div aria-live="polite">{!pending && state.message && <p className={`notice ${state.ok ? 'ok' : 'error'}`}>{state.message}</p>}</div>
        <button className="button" disabled={pending}>Guardar</button>
        <p className="hint">El cambio también llega a las actividades a las que ya te has apuntado y aún no se han celebrado.</p>
      </form>
      <div className="stack">
        {announcements && <Announcements key={person.announcements.join()} person={person} />}
        <form action={leaveAccount}><button className="button secondary neutral"><Icon name="exit" />Cerrar sesión</button></form>
        <DeleteAccount />
      </div>
    </div>
  );
}

function Announcements({ person }: { person: Details }) {
  const [on, setOn] = useState(person.announcements.length > 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="card">
      <label className="check">
        <input type="checkbox" checked={on} disabled={pending} onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          start(async () => { const message = await changeAnnouncements(next); setError(message); if (message) setOn(!next); });
        }} />
        <span><b>Avisadme de las actividades nuevas</b><small>{person.announcements.length ? `De ${list(person.announcements)}.` : person.centerName ? `De ${person.centerName}.` : 'Guarda antes tu centro.'}</small></span>
      </label>
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button className="button destructive" type="button" onClick={() => { setError(null); setOpen(true); }}>Borrar mi cuenta</button>
      <p className="muted">Tus plazas siguen siendo tuyas aunque borres la cuenta.</p>
      {open && (
        <Dialog title="¿Borrar tu cuenta?" onClose={() => setOpen(false)}>
          <p>Dejarás de ver aquí tus actividades y de recibir avisos de las nuevas. Tus plazas no cambian: puedes verlas o liberarlas con el enlace de cada correo.</p>
          <p>Para borrar también tus inscripciones, mira <a href="/privacidad">cómo usamos tus datos</a>.</p>
          {error && <p className="notice error" role="alert">{error}</p>}
          <button className="button destructive solid" type="button" disabled={pending} onClick={() => start(async () => setError((await deleteAccount()) ?? null))}>Sí, borrar mi cuenta</button>
          <button className="button secondary" type="button" data-first onClick={() => setOpen(false)}>No, volver</button>
        </Dialog>
      )}
    </>
  );
}
