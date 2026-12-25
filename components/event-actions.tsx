'use client';

import { useState, useTransition } from 'react';
import { cancelEvent, deleteDraft, unpublishEvent } from '@/app/panel/actions';
import { ArchiveButton, DuplicateButton, RestoreButton } from '@/components/event-dialogs';
import type { EventDetail } from '@/lib/events';

/** Lo que se puede hacer con un evento además de editarlo. */
export function EventActions({ event }: { event: EventDetail }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const { id, status, registrations, past, archived } = event;
  const people = registrations === 1 ? 'Hay 1 persona inscrita' : `Hay ${registrations} personas inscritas`;
  const run = (question: string, action: typeof cancelEvent) => {
    if (!window.confirm(question)) return;
    startTransition(async () => setError((await action(id))?.message));
  };

  return (
    <section className="card other-actions">
      <h2>Otras acciones</h2>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div>
        <h3>Duplicar</h3>
        <p>Crea un borrador con los mismos datos y otra fecha. No copia a los inscritos.</p>
        <DuplicateButton event={event} dates={event} label="Duplicar evento" />
      </div>
      {archived ? (
        <div>
          <h3>Recuperar</h3>
          <p>Vuelve a su pestaña y a la web pública.</p>
          <RestoreButton event={event} />
        </div>
      ) : (status === 'cancelled' || (status === 'published' && past)) && (
        <div>
          <h3>Archivar</h3>
          <p>Lo quita de la web y de las listas del día a día. Sigue contando en Estadísticas.</p>
          <ArchiveButton event={event} unmarked={status === 'published' ? event.pending : 0} label="Archivar evento" />
        </div>
      )}
      {status === 'published' && !past && (
        <div>
          <h3>Volver a borrador</h3>
          {event.everRegistered ? <p>No se puede: ya se ha apuntado alguien.</p> : (
            <>
              <p>Dejará de verse en la web hasta que lo publiques de nuevo.</p>
              <button className="button secondary" type="button" disabled={pending}
                onClick={() => run('¿Volver a borrador? Dejará de verse en la web.', unpublishEvent)}>Volver a borrador</button>
            </>
          )}
        </div>
      )}
      {status === 'published' && !archived && (
        <div>
          <h3>Cancelar evento</h3>
          <p>Seguirá visible como cancelado y no se puede reactivar.</p>
          <button className="button destructive" type="button" disabled={pending}
            onClick={() => run(`¿Cancelar este evento? No se puede reactivar.${registrations ? ` ${people} y EventFlow no envía avisos.` : ''}`, cancelEvent)}>Cancelar evento</button>
        </div>
      )}
      {status === 'draft' && (
        <div>
          <h3>Eliminar borrador</h3>
          <p>Se borrará definitivamente.</p>
          <button className="button destructive" type="button" disabled={pending}
            onClick={() => run('¿Eliminar este borrador? No se puede deshacer.', deleteDraft)}>Eliminar borrador</button>
        </div>
      )}
    </section>
  );
}
