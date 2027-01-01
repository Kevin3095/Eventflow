'use client';

import { useState, useTransition } from 'react';
import { correctPerson, erasePerson } from '@/app/panel/participantes/actions';
import { Dialog } from '@/components/dialog';
import type { Participant } from '@/lib/event-options';

export type CenterOption = { id: string; name: string };

/** Confirmación del borrado. `upcoming` son las plazas que perderá; sin él, no se sabe. */
export function ErasePerson({ email, name, upcoming, onClose, onDone }: {
  email: string; name?: string; upcoming?: number; onClose: () => void; onDone: () => void;
}) {
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  return (
    <Dialog title={`¿Borrar los datos de ${name ?? email}?`} onClose={onClose}>
      <ul className="points">
        <li>Se borran su nombre y su correo en todos los centros. De su centro solo queda la cifra.</li>
        {upcoming === undefined ? <li>Si tiene alguna plaza o puesto en una lista de espera, los pierde.</li>
          : upcoming > 0 && <li>Pierde su plaza en <b>{upcoming === 1 ? '1 actividad próxima' : `${upcoming} actividades próximas`}</b>. Si alguien espera, pasará a esa persona.</li>}
        <li>Las cifras de actividades pasadas no cambian.</li>
      </ul>
      <p><b>No se puede deshacer.</b></p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button destructive solid" type="button" disabled={pending} onClick={() => startTransition(async () => {
        const message = await erasePerson(email);
        if (message) setError(message); else onDone();
      })}>{pending ? 'Borrando…' : 'Sí, borrar sus datos'}</button>
      <button className="button secondary" type="button" data-first onClick={onClose}>No borrar</button>
    </Dialog>
  );
}

/** Corregir o borrar los datos de una persona en todas sus inscripciones. */
export function PersonData({ person, centers, onDone }: { person: Participant; centers: CenterOption[]; onDone: (text: string, erased: boolean) => void }) {
  const [open, setOpen] = useState<'edit' | 'erase' | null>(null);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const close = () => { setOpen(null); setError(''); };
  return (
    <section className="person-data">
      <h3>Sus datos personales</h3>
      <p className="hint">Por si pide cambiarlos o borrarlos.</p>
      <div className="row-actions">
        <button className="button secondary" type="button" onClick={() => setOpen('edit')}>Corregir datos</button>
        <button className="button destructive" type="button" onClick={() => setOpen('erase')}>Borrar sus datos</button>
      </div>
      {open === 'edit' && (
        <Dialog title="Corregir datos" onClose={close}>
          <form className="stack" onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(async () => {
              const message = await correctPerson(person.email, data);
              if (message) setError(message); else { close(); onDone('Datos corregidos en todas sus inscripciones.', false); }
            });
          }}>
            <p>Se cambian en todas sus inscripciones. El correo no se puede cambiar: identifica a la persona.</p>
            <div className="field"><label htmlFor="fullName">Nombre y apellidos</label><input id="fullName" name="fullName" required maxLength={120} autoComplete="off" defaultValue={person.fullName} /></div>
            <div className="field"><label htmlFor="centerId">Centro de trabajo</label>
              <select id="centerId" name="centerId" defaultValue={centers.find((c) => c.name === person.centerName)?.id}>
                {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></div>
            {error && <p className="notice error" role="alert">{error}</p>}
            <button className="button" disabled={pending}>Guardar cambios</button>
            <button className="button secondary" type="button" onClick={close}>Volver</button>
          </form>
        </Dialog>
      )}
      {open === 'erase' && (
        <ErasePerson email={person.email} name={person.fullName} upcoming={person.activities.filter((a) => a.result === 'upcoming').length}
          onClose={close} onDone={() => onDone('Datos borrados.', true)} />
      )}
    </section>
  );
}
