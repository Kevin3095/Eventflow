'use client';

import { useState, useTransition } from 'react';
import { saveSport, setSportActive } from '@/app/panel/deportes/actions';
import { Icon } from '@/components/icon';
import type { Sport } from '@/lib/event-options';

type Row = Sport & { events: number };

export function SportManager({ sports }: { sports: Row[] }) {
  const [pending, startTransition] = useTransition();
  /** Deporte que se renombra, 'new' para añadir uno, o null con el formulario cerrado. */
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const active = sports.filter((s) => s.active).length;
  const off = sports.length - active;
  const sport = editing === 'new' ? null : editing;
  const show = (next: typeof editing) => { setError(null); setNotice(null); setEditing(next); };

  return (
    <>
      <div className="heading">
        <div>
          <h1>Deportes</h1>
          <p className="subtitle">{active} {active === 1 ? 'activo' : 'activos'}{off > 0 && ` y ${off} ${off === 1 ? 'desactivado' : 'desactivados'}`}. Los mismos para todos los centros.</p>
        </div>
        <button className="button" type="button" onClick={() => show('new')}><Icon name="plus" />Añadir deporte</button>
      </div>
      <div aria-live="polite">
        {!pending && notice && <p className={`notice ${notice.ok ? 'ok' : 'error'}`}>{notice.text}</p>}
      </div>
      <div className={editing ? 'sports editing' : 'sports'}>
        <table className="events">
          <thead><tr><th scope="col">Deporte</th><th scope="col">Eventos</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
          <tbody>
            {sports.map((s) => (
              <tr key={s.id}>
                <td>{s.name}{!s.active && <> <span className="badge">Desactivado</span></>}</td>
                <td>{s.events}<span className="mobile-only"> {s.events === 1 ? 'evento' : 'eventos'}</span></td>
                <td>
                  <div className="row-actions">
                    <button className="button secondary" type="button" onClick={() => show(s)}>Cambiar nombre<span className="sr-only"> de {s.name}</span></button>
                    <button className="button secondary" type="button" disabled={pending} onClick={() => startTransition(async () => {
                      const message = await setSportActive(s.id, !s.active);
                      setNotice(message ? { ok: false, text: message } : {
                        ok: true, text: s.active ? `${s.name} ya no se puede elegir en eventos nuevos. Los que lo usan lo conservan.` : `${s.name} se puede volver a elegir.`,
                      });
                    })}>{s.active ? 'Desactivar' : 'Activar'}<span className="sr-only"> {s.name}</span></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {editing && (
          <form className="card stack" key={sport?.id ?? 'new'} onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get('name'));
            startTransition(async () => {
              const message = await saveSport(sport?.id ?? null, name);
              setError(message);
              if (message) return;
              setEditing(null);
              setNotice({ ok: true, text: sport ? 'Nombre cambiado.' : 'Deporte añadido.' });
            });
          }}>
            <h2>{sport ? 'Cambiar nombre' : 'Añadir deporte'}</h2>
            <div className="field">
              <label htmlFor="name">Nombre del deporte</label>
              <input id="name" name="name" required maxLength={60} autoComplete="off" autoFocus defaultValue={sport?.name}
                aria-invalid={error ? true : undefined} aria-describedby={error ? 'name-error' : undefined} />
              {error && <p className="field-error" id="name-error" role="alert">{error}</p>}
            </div>
            <div className="row-actions">
              <button className="button" disabled={pending}>Guardar</button>
              <button className="button secondary" type="button" onClick={() => setEditing(null)}>Cancelar</button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
