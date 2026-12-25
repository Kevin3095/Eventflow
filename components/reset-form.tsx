'use client';

import Link from 'next/link';
import { startTransition, useActionState, useEffect, useRef } from 'react';
import { requestReset, type ResetState } from '@/app/recuperar/actions';

/** `local`: los correos no salen de este ordenador, se guardan en una carpeta. */
export function ResetForm({ local }: { local: boolean }) {
  const [state, action, pending] = useActionState(requestReset, {} as ResetState);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (state.email) title.current?.focus(); }, [state.email]);

  if (state.email) {
    return (
      <>
        <h1 ref={title} tabIndex={-1}>Mira tu correo</h1>
        <p>Si <b>{state.email}</b> tiene acceso al panel, le llegará un correo en unos minutos. El botón funciona durante 1 hora.</p>
        <p>¿No llega? Mira en correo no deseado o pide un enlace a la administración.</p>
        {local && <p className="notice">Modo de prueba: el correo no se envía. Ábrelo en la carpeta «.local/correos» de EventFlow.</p>}
        <Link href="/login">Volver al acceso</Link>
      </>
    );
  }
  return (
    <>
      <h1>Recupera tu acceso</h1>
      <p>Escribe el correo con el que entras y te mandaremos un botón para elegir otra contraseña.</p>
      <form className="stack" action={action} onSubmit={(e) => {
        e.preventDefault(); // Evita que React vacíe el formulario si hay un error.
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}>
        {state.error && <p className="notice error" role="alert">{state.error}</p>}
        <div className="field">
          <label htmlFor="email">Correo electrónico</label>
          <input id="email" name="email" type="email" autoComplete="username" maxLength={254} required />
        </div>
        <button className="button" disabled={pending}>{pending ? 'Enviando…' : 'Enviar correo'}</button>
      </form>
      <Link href="/login">Volver</Link>
    </>
  );
}
