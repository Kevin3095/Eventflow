'use client';

import { startTransition, useActionState } from 'react';
import { acceptAction } from '@/app/entrar/actions';

export function InvitationForm({ token, email }: { token: string; email: string }) {
  const [error, action, pending] = useActionState(acceptAction, null);
  return (
    // `action` evita que la contraseña acabe en la URL si se envía antes de cargar el JavaScript.
    <form className="stack" action={action} onSubmit={(e) => {
      e.preventDefault(); // Evita que React vacíe el formulario si hay un error.
      const data = new FormData(e.currentTarget);
      startTransition(() => action(data));
    }}>
      {error && <p className="notice error" role="alert">{error}</p>}
      <input type="hidden" name="token" value={token} />
      {/* Para que el gestor de contraseñas guarde también la cuenta. */}
      <input className="sr-only" type="email" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" />
      <div className="field">
        <label htmlFor="password">Elige una contraseña</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={200} required aria-describedby="password-hint" />
        <p className="hint" id="password-hint">Al menos 12 caracteres.</p>
      </div>
      <div className="field">
        <label htmlFor="repeat">Repite la contraseña</label>
        <input id="repeat" name="repeat" type="password" autoComplete="new-password" maxLength={200} required />
      </div>
      <button className="button" disabled={pending}>{pending ? 'Guardando…' : 'Guardar y entrar'}</button>
    </form>
  );
}
