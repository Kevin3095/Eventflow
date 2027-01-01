'use client';

import { useState, useTransition } from 'react';
import { changeAccess, newAccessLink, toggleAccess } from '@/app/panel/personas/actions';
import { AccessForm } from '@/components/access-form';
import { AccessLink } from '@/components/access-link';
import { Dialog } from '@/components/dialog';
import type { AccessState } from '@/lib/event-options';

type Props = {
  person: { id: string; fullName: string; role: string; centerIds: string[]; active: boolean };
  centers: { id: string; name: string; active: boolean }[];
};

export function AccessManager({ person, centers }: Props) {
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [removing, setRemoving] = useState(false);

  const run = (work: () => Promise<AccessState>, done: string) => startTransition(async () => {
    setToken('');
    const result = await work();
    setToken(result.token ?? '');
    setNotice(result.message ? { ok: false, text: result.message } : done ? { ok: true, text: done } : null);
  });

  return (
    <>
      <div aria-live="polite">
        {!pending && notice && <p className={`notice ${notice.ok ? 'ok' : 'error'}`}>{notice.text}</p>}
      </div>
      <div className="person-access">
        {person.active && (
          <section className="side" aria-label="Rol y centros">
            <AccessForm centers={centers} person={person} save={(data) => changeAccess(person.id, data)} />
          </section>
        )}
        <section className="card stack" aria-label="Acceso">
          {person.active ? (
            <>
              {token ? <AccessLink token={token} /> : (
                <>
                  <h2>Contraseña</h2>
                  <p>Si no ha entrado nunca o ha olvidado la contraseña, crea un enlace nuevo. El anterior dejará de servir.</p>
                  <button className="button secondary" type="button" disabled={pending}
                    onClick={() => run(() => newAccessLink(person.id), '')}>Nuevo enlace</button>
                </>
              )}
              <h2>Quitar acceso</h2>
              <p>No podrá entrar, pero sus eventos se conservan. Puedes devolvérselo cuando quieras.</p>
              <button className="button destructive" type="button" disabled={pending} onClick={() => setRemoving(true)}>Quitar acceso</button>
            </>
          ) : (
            <>
              <h2>Sin acceso</h2>
              <p>Si se lo devuelves, tendrá el mismo rol, los mismos centros y la misma contraseña.</p>
              <button className="button" type="button" disabled={pending}
                onClick={() => run(() => toggleAccess(person.id, true), 'Acceso devuelto.')}>Devolver acceso</button>
            </>
          )}
        </section>
      </div>
      {removing && (
        <Dialog title="¿Quitar el acceso?" onClose={() => setRemoving(false)}>
          <p><b>{person.fullName}</b> dejará de poder entrar ahora mismo, aunque tenga el panel abierto. Sus eventos se conservan.</p>
          <button className="button destructive solid" type="button" onClick={() => {
            setRemoving(false);
            run(() => toggleAccess(person.id, false), 'Acceso quitado.');
          }}>Sí, quitar el acceso</button>
          <button className="button secondary" type="button" data-first onClick={() => setRemoving(false)}>No, volver</button>
        </Dialog>
      )}
    </>
  );
}
