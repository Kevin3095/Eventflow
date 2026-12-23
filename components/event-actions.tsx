'use client';

import { useState, useTransition } from 'react';
import { cancelEvent, deleteDraft } from '@/app/panel/actions';
import type { EventStatus } from '@/lib/event-options';

export function EventActions({ id, status, registrations }: { id: string; status: EventStatus; registrations: number }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  if (status === 'cancelled') return null;

  const draft = status === 'draft';
  const people = registrations === 1 ? 'Hay 1 persona inscrita' : `Hay ${registrations} personas inscritas`;
  const question = draft
    ? '¿Eliminar este borrador? No se puede deshacer.'
    : `¿Cancelar este evento? No se puede reactivar.${registrations ? ` ${people} y EventFlow no envía avisos.` : ''}`;

  return (
    <section className="card danger">
      <h2>{draft ? 'Eliminar borrador' : 'Cancelar evento'}</h2>
      <p>{draft ? 'Se borrará definitivamente.' : 'Seguirá visible como cancelado y no admitirá inscripciones.'}</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button destructive" disabled={pending} onClick={() => {
        if (!window.confirm(question)) return;
        startTransition(async () => {
          const result = await (draft ? deleteDraft(id) : cancelEvent(id));
          setError(result?.message);
        });
      }}>{draft ? 'Eliminar borrador' : 'Cancelar evento'}</button>
    </section>
  );
}
