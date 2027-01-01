'use client';

import { useState, useSyncExternalStore } from 'react';
import { Icon } from '@/components/icon';

const never = () => () => {};

/** Enlace privado de una persona: copiarlo o enviárselo con las opciones de su teléfono. */
export function PrivateLink({ url, title, text, here = false, many = false }: {
  url: string; title: string; text: string;
  /** Ya está en la página de su enlace. */
  here?: boolean;
  /** `url` son varios enlaces, uno en cada línea: se copian juntos y no se abre ninguno. */
  many?: boolean;
}) {
  const [copied, setCopied] = useState<boolean>();
  const ready = useSyncExternalStore(never, () => true, () => false);
  const canShare = useSyncExternalStore(never, () => typeof navigator.share === 'function', () => false);

  async function copy() {
    setCopied(await navigator.clipboard?.writeText(url).then(() => true, () => false) ?? false);
  }

  return (
    <section className="private-link">
      <h3>{title}</h3>
      <p>{text}</p>
      {ready && (
        <div className="private-link-actions">
          <button className="button" type="button" onClick={copy}><Icon name={copied ? 'check' : 'link'} />{copied ? 'Copiado' : many ? 'Copiar los enlaces' : here ? 'Copiar mi enlace' : 'Copiar'}</button>
          {/* Si se cancela el envío no hay nada que explicar. */}
          {canShare && <button className="button secondary" type="button" onClick={() => navigator.share(many ? { title: 'Mis inscripciones', text: url } : { title: 'Mi inscripción', url }).catch(() => {})}><Icon name="share" />Enviármelo</button>}
        </div>
      )}
      <p className="sr-only" role="status">{copied && 'Enlace copiado.'}</p>
      {copied === false && (
        <>
          <p className="field-error" role="alert">No se ha podido copiar. Selecciona el enlace y cópialo a mano.</p>
          {many ? <textarea readOnly rows={4} value={url} aria-label="Mis enlaces privados" onFocus={(e) => e.currentTarget.select()} />
            : <input readOnly value={url} aria-label="Mi enlace privado" onFocus={(e) => e.currentTarget.select()} />}
        </>
      )}
      {!here && !many && <a href={url}>Abrir mi página privada</a>}
      {here && !ready && <p>Guarda esta página en tus favoritos.</p>}
    </section>
  );
}
