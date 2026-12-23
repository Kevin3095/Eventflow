'use client';

import { startTransition, useActionState } from 'react';
import { loginAction } from '@/app/login/actions';

export function LoginForm() {
  const [error, action, pending] = useActionState(loginAction, null);
  return (
    // `action` evita que la contraseña acabe en la URL si se envía antes de cargar el JavaScript.
    <form className="card stack" action={action} onSubmit={(e) => {
      e.preventDefault(); // Evita que React vacíe el formulario si hay un error.
      const data = new FormData(e.currentTarget);
      startTransition(() => action(data));
    }}>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="field">
        <label htmlFor="email">Correo electrónico</label>
        <input id="email" name="email" type="email" autoComplete="username" required />
      </div>
      <div className="field">
        <label htmlFor="password">Contraseña</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <button className="button" disabled={pending}>{pending ? 'Entrando…' : 'Entrar'}</button>
    </form>
  );
}
