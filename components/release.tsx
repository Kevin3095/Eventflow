'use client';

import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import { releaseRegistration } from '@/app/(public)/actions';
import { Dialog } from '@/components/dialog';
import type { Expected } from '@/lib/own-registration';

type Props = { token: string; expected: Expected; path: string; eventName: string; consequence: string };

function Confirmation({ token, expected, no }: Props & { no: ReactNode }) {
  const [state, action, pending] = useActionState(releaseRegistration, {});
  return (
    <form action={action}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="expected" value={expected} />
      {!pending && state.message && <p className="notice error" role="alert">{state.message}</p>}
      <button className="button destructive solid" disabled={pending}>
        {pending ? 'Un momento…' : expected === 'active' ? 'Sí, liberar mi plaza' : 'Sí, salir de la lista'}
      </button>
      {no}
    </form>
  );
}

/** Liberar la plaza o salir de la lista. Siempre pide confirmación: sin JavaScript, en la propia página. */
export function Release({ asking, ...props }: Props & { asking: boolean }) {
  const [open, setOpen] = useState(false);
  const place = props.expected === 'active';
  const title = place ? '¿Liberar tu plaza?' : '¿Salir de la lista?';
  const keep = place ? 'No, me la quedo' : 'No, sigo esperando';
  const text = <p>{place ? 'Dejarás de estar en' : 'Perderás tu puesto en la lista de'} <b>{props.eventName}</b>. {props.consequence}</p>;
  if (asking) {
    return (
      <section className="release-confirm" aria-label={title}>
        <h2>{title}</h2>
        {text}
        <Confirmation {...props} no={<a className="button secondary" href={props.path}>{keep}</a>} />
      </section>
    );
  }
  return (
    <>
      <a className="button destructive" href={`${props.path}?liberar=1`} role="button" aria-haspopup="dialog"
        onClick={(e) => { e.preventDefault(); setOpen(true); }}
        onKeyDown={(e) => { if (e.key === ' ') { e.preventDefault(); setOpen(true); } }}>
        {place ? 'Liberar mi plaza' : 'Salir de la lista'}</a>
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          {text}
          <Confirmation {...props} no={<button className="button secondary" type="button" data-first onClick={() => setOpen(false)}>{keep}</button>} />
        </Dialog>
      )}
    </>
  );
}

// Fuera del componente: al liberar la plaza cambia toda la pantalla y el título se monta de nuevo.
let last: { path: string; title: string } | undefined;

/** Título de «Mi inscripción». Si cambia sin salir de la página, se lleva el foco para que se lea. */
export function StatusTitle({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const path = window.location.pathname;
    if (last?.path === path && last.title !== children) ref.current?.focus();
    last = { path, title: children };
  }, [children]);
  return <h1 ref={ref} tabIndex={-1}>{children}</h1>;
}
