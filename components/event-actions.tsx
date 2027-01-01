'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { cancelEvent, deleteDraft, featureEvent, unpublishEvent } from '@/app/panel/actions';
import { Dialog } from '@/components/dialog';
import { ArchiveButton, DuplicateButton, RestoreButton } from '@/components/event-dialogs';
import { Icon } from '@/components/icon';
import { ScopeChoice } from '@/components/scope-choice';
import type { EventDetail } from '@/lib/events';

const people = (n: number) => (n === 1 ? '1 persona' : `${n} personas`);

function CancelButton({ event, mails }: { event: EventDetail; mails: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  // Si ya ha empezado no se escribe a nadie: las personas ya están allí.
  const series = event.laterPublished > 0;
  const [later, setLater] = useState(series);
  const all = series && later;
  const told = all ? event.laterPeople : event.started ? 0 : event.registrations + event.waiting;
  return (
    <>
      <button className="button destructive" type="button" onClick={() => { setError(undefined); setOpen(true); }}>Cancelar evento</button>
      {open && (
        <Dialog title={series ? '¿Qué quieres cancelar?' : `¿Cancelar «${event.name}»?`} onClose={() => setOpen(false)}>
          <form onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const { ok, message } = await cancelEvent(event.id, reason, all);
              setError(message);
              if (ok) setOpen(false);
            });
          }}>
            {series && <ScopeChoice day={event.startsAt.slice(0, 10)} count={event.laterPublished + 1} later={later} onChange={setLater} />}
            <ul className="points">
              {told > 0 && (mails ? <li><b>{people(told)}</b> {told === 1 ? 'recibirá' : 'recibirán'} {all ? 'un solo correo' : 'un correo'}{!all && event.waiting > 0 && ', también en la lista de espera'}.</li>
                : <li><b>Los correos aún no se envían.</b> Avisa tú a {told === 1 ? 'la persona apuntada' : `las ${told} personas apuntadas o en espera`}.</li>)}
              <li>{all ? 'En la web seguirán saliendo, marcadas como canceladas.' : 'En la web seguirá saliendo, marcada como cancelada.'}</li>
              <li><b>{all ? 'No se pueden volver a activar.' : 'No se puede volver a activar.'}</b></li>
            </ul>
            {told > 0 && (
              <div className="field">
                <label htmlFor="reason">Motivo (opcional)</label>
                <textarea id="reason" rows={3} maxLength={500} value={reason} aria-describedby="reason-hint" onChange={(e) => setReason(e.target.value)} />
                <p className="hint" id="reason-hint">Saldrá en el correo tal como lo escribas.</p>
              </div>
            )}
            {error && <p className="notice error" role="alert">{error}</p>}
            <button className="button destructive solid" disabled={pending}>{all ? `Cancelar ${event.laterPublished + 1} fechas${told > 0 && mails ? ' y avisar' : ''}` : told > 0 && mails ? 'Cancelar y avisar' : 'Sí, cancelar la actividad'}</button>
            <button className="button secondary neutral" type="button" onClick={() => setOpen(false)}>No cancelar</button>
          </form>
        </Dialog>
      )}
    </>
  );
}

/** Lo que se puede hacer con un evento además de editarlo. */
export function EventActions({ event, canFeature, featured, mails }: {
  event: EventDetail; canFeature: boolean; mails: boolean; featured: { id: string; name: string } | null;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const { id, status, past, started, archived } = event;
  const run = (question: string, action: typeof deleteDraft) => {
    if (!window.confirm(question)) return;
    startTransition(async () => setError((await action(id))?.message));
  };

  return (
    <section className="card other-actions">
      <h2>Otras acciones</h2>
      {error && <p className="notice error" role="alert">{error}</p>}
      {status === 'published' && !started && !archived && (
        <div>
          <h3>Anunciar</h3>
          <p>Avisa por correo a quien ha pedido saber de actividades nuevas, o comparte el enlace.</p>
          <Link className="button secondary" href={`/panel/eventos/${id}/anunciar`}><Icon name="mail" />Anunciar la actividad</Link>
        </div>
      )}
      {canFeature && status === 'published' && !started && !archived && (
        <div>
          <h3>Destacar en la portada</h3>
          <p>{featured?.id === id ? 'Ahora ocupa el espacio grande de la portada.' : <>Ocupa el espacio grande de la portada. Solo puede haber una{featured && <>: sustituye a «{featured.name}»</>}.</>}</p>
          <button className="button secondary" type="button" disabled={pending}
            onClick={() => startTransition(async () => setError((await featureEvent(id, featured?.id !== id))?.message))}>
            <Icon name="star" />{featured?.id === id ? 'Quitar de la portada' : 'Destacar'}
          </button>
        </div>
      )}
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
          <CancelButton event={event} mails={mails} />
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
