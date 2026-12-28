'use client';

import { startTransition, useActionState, useEffect, useRef } from 'react';
import { subscribe, type SubscribeState } from '@/app/(public)/avisos/actions';

export function SubscribeForm({ centers, mail }: { centers: { id: string; name: string }[]; mail: boolean }) {
  const [state, action, pending] = useActionState(subscribe, {} as SubscribeState);
  const errors = state.errors ?? {};
  const done = useRef<HTMLElement>(null);
  useEffect(() => { if (state.email) done.current?.focus(); }, [state.email]);
  if (state.email) {
    return (
      <section className="notices-done" ref={done} tabIndex={-1} aria-labelledby="pedido">
        <h2 id="pedido">Falta un paso</h2>
        {mail ? <p>Hemos escrito a <b>{state.email}</b>. Abre el correo y confirma que quieres avisos. Si no llega, mira en correo no deseado.</p>
          : <p><b>Los correos aún no se envían.</b> El de confirmación se ha guardado en el ordenador de EventFlow.</p>}
      </section>
    );
  }
  return (
    // `action` permite enviarlo aunque el JavaScript no haya cargado.
    <form className="stack" action={action} onSubmit={(e) => {
      e.preventDefault(); // Evita que React vacíe el formulario si hay errores.
      const data = new FormData(e.currentTarget);
      startTransition(() => action(data));
    }}>
      <div className="field">
        <label htmlFor="email">Correo electrónico</label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="email"
          aria-invalid={errors.email ? true : undefined} aria-describedby={errors.email ? 'email-error' : undefined} />
        {errors.email && <p className="field-error" id="email-error">{errors.email}</p>}
      </div>
      <fieldset aria-describedby={errors.centers ? 'centers-error' : undefined}>
        <legend>¿De qué centros?</legend>
        <div className="checks">{centers.map((c) => (
          <label key={c.id}><input type="checkbox" name="centers" value={c.id} defaultChecked={centers.length === 1} />{c.name}</label>
        ))}</div>
        {errors.centers && <p className="field-error" id="centers-error">{errors.centers}</p>}
      </fieldset>
      <div aria-live="polite">{!pending && state.message && <p className="notice error">{state.message}</p>}</div>
      <button className="button" disabled={pending}>{pending ? 'Enviando…' : 'Quiero avisos'}</button>
      <p className="hint">Solo actividades, sin publicidad. Puedes dejarlos cuando quieras, desde cualquier aviso. <a href="/privacidad">Cómo usamos tus datos</a></p>
    </form>
  );
}
