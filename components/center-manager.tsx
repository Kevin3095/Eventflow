'use client';

import { useState, useTransition } from 'react';
import { saveCenter, setCenterActive } from '@/app/panel/centros/actions';
import { Dialog } from '@/components/dialog';
import { Court, Icon } from '@/components/icon';
import { list } from '@/lib/event-options';

type Center = { id: string; name: string; active: boolean; managers: string[]; people: number; upcoming: number };
type Open = { kind: 'name'; center?: Center } | { kind: 'off'; center: Center } | null;

const count = (n: number, one: string, many: string, none: string) => (n === 0 ? none : n === 1 ? `1 ${one}` : `${n} ${many}`);

export function CenterManager({ centers }: { centers: Center[] }) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const active = centers.filter((c) => c.active).length;
  const show = (next: Open) => { setError(null); setNotice(null); setOpen(next); };

  const toggle = (center: Center) => startTransition(async () => {
    const message = await setCenterActive(center.id, !center.active);
    setNotice(message ? { ok: false, text: message } : { ok: true, text: `${center.name} está ${center.active ? 'desactivado' : 'activo'}.` });
  });

  return (
    <>
      <div className="heading">
        <div>
          <h1>Centros</h1>
          <p className="subtitle">{count(active, 'activo', 'activos', 'Ninguno activo')}{active < centers.length && ` y ${count(centers.length - active, 'inactivo', 'inactivos', '')}`}</p>
        </div>
        <button className="button" type="button" onClick={() => show({ kind: 'name' })}><Icon name="plus" />Añadir centro</button>
      </div>
      <div aria-live="polite">
        {!pending && notice && <p className={`notice ${notice.ok ? 'ok' : 'error'}`}>{notice.text}</p>}
      </div>
      <ul className="centers">
        {centers.map((c) => (
          <li key={c.id} className={c.active ? undefined : 'inactive'}>
            <div className="center-band"><Court /><span className="badge">{c.active ? 'Activo' : 'Inactivo'}</span></div>
            <h2>{c.name}</h2>
            <p><b>{c.managers.length > 1 ? 'Responsables' : 'Responsable'}:</b> {c.managers.length ? list(c.managers) : 'tú'}</p>
            <p className="muted">{count(c.people, 'persona con acceso, además de ti', 'personas con acceso, además de ti', 'Nadie más con acceso')}</p>
            <p className="muted">{count(c.upcoming, 'evento próximo', 'eventos próximos', 'Sin eventos próximos')}</p>
            <div className="row-actions">
              <button className="button secondary" type="button" onClick={() => show({ kind: 'name', center: c })}>Cambiar nombre<span className="sr-only"> de {c.name}</span></button>
              <button className="button secondary" type="button" disabled={pending} onClick={() => (c.active ? show({ kind: 'off', center: c }) : toggle(c))}>
                {c.active ? 'Desactivar' : 'Activar'}<span className="sr-only"> {c.name}</span></button>
            </div>
          </li>
        ))}
      </ul>
      {open?.kind === 'name' && (
        <Dialog title={open.center ? 'Cambiar nombre' : 'Añadir centro'} onClose={() => setOpen(null)}>
          <form className="stack" onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(async () => {
              const message = await saveCenter(open.center?.id ?? null, data);
              setError(message);
              if (message) return;
              setOpen(null);
              setNotice({ ok: true, text: open.center ? 'Nombre cambiado.' : 'Centro añadido.' });
            });
          }}>
            <div className="field">
              <label htmlFor="name">Nombre del centro</label>
              <input id="name" name="name" required maxLength={120} autoComplete="off" data-first defaultValue={open.center?.name}
                aria-invalid={error ? true : undefined} aria-describedby={error ? 'name-error' : undefined} />
              {error && <p className="field-error" id="name-error" role="alert">{error}</p>}
            </div>
            <button className="button" disabled={pending}>Guardar</button>
            <button className="button secondary" type="button" onClick={() => setOpen(null)}>No, volver</button>
          </form>
        </Dialog>
      )}
      {open?.kind === 'off' && (
        <Dialog title="¿Desactivar el centro?" onClose={() => setOpen(null)}>
          <p>En <b>{open.center.name}</b> no se podrán crear eventos y nadie podrá elegirlo al inscribirse. Sus eventos e inscritos se conservan, y puedes volver a activarlo.</p>
          <button className="button destructive solid" type="button" onClick={() => { setOpen(null); toggle(open.center); }}>Sí, desactivar</button>
          <button className="button secondary" type="button" data-first onClick={() => setOpen(null)}>No, volver</button>
        </Dialog>
      )}
    </>
  );
}
