'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/icon';

/** Enlace recién creado. Solo se monta en el navegador, tras pulsar un botón. */
export function NewLink({ path, title, hint, label, message }: { path: string; title: string; hint: string; label: string; message: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const url = `${window.location.origin}${path}`;
  const local = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const text = `${message} ${url}`;

  async function copy() {
    field.current?.select();
    setCopied(await navigator.clipboard?.writeText(url).then(() => true, () => false) ?? false);
  }

  return (
    <div className="access-link">
      <h3>{title}</h3>
      <p className="hint">{hint}</p>
      <input ref={field} readOnly value={url} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button className="button" type="button" onClick={copy}><Icon name={copied ? 'check' : 'copy'} />{copied ? 'Enlace copiado' : 'Copiar enlace'}</button>
      <a className="button secondary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
      <p className="sr-only" role="status">{copied && 'Enlace copiado.'}</p>
      {copied === false && <p className="field-error" role="alert">No se ha podido copiar. Selecciona el enlace y cópialo a mano.</p>}
      {local && <p className="notice">EventFlow aún no está en internet: este enlace solo se abre en este ordenador.</p>}
    </div>
  );
}

export const AccessLink = ({ token, mailed = false }: { token: string; mailed?: boolean }) => (
  <NewLink path={`/entrar/${token}`} title={mailed ? 'Le hemos enviado un correo' : 'Envíale este enlace'} label="Enlace de acceso" message="Tienes acceso a EventFlow. Elige tu contraseña aquí:"
    hint={`${mailed ? 'Si no le llega, pásale este enlace para elegir su contraseña.' : 'Con él elegirá su contraseña.'} Sirve una sola vez y caduca en 7 días. No se volverá a mostrar.`} />
);
