'use client';

import { useState, useTransition } from 'react';
import { removeComment } from '@/app/panel/eventos/[id]/inscritos/actions';
import { Dialog } from '@/components/dialog';
import { Stars } from '@/components/stars';

type Comment = { id: string; rating: number; comment: string };

export function ReviewComments({ eventId, comments }: { eventId: string; comments: Comment[] }) {
  const [removing, setRemoving] = useState<Comment | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  const remove = ({ id }: Comment) => startTransition(async () => {
    const { message } = await removeComment(eventId, id);
    setNotice(message ? { ok: false, text: message } : { ok: true, text: 'Comentario borrado. La nota se conserva.' });
    setRemoving(null);
  });
  return (
    <section className="card">
      <h2>Comentarios</h2>
      <p className="muted">Sin nombres, también para ti. Puedes borrar uno si falta al respeto o menciona a alguien: la nota se conserva.</p>
      <div aria-live="polite">{notice && <p className={`notice ${notice.ok ? 'ok' : 'error'}`}>{notice.text}</p>}</div>
      {comments.length === 0 ? <p>Nadie ha dejado un comentario.</p> : (
        <ul className="rows comments">{comments.map((c) => (
          <li key={c.id}>
            <Stars rating={c.rating} /><p>{c.comment}</p>
            <button className="text-button danger" type="button" onClick={() => setRemoving(c)}>Borrar comentario</button>
          </li>
        ))}</ul>
      )}
      {removing && (
        <Dialog title="¿Borrar este comentario?" onClose={() => setRemoving(null)}>
          <p>«{removing.comment}»</p>
          <p>No se puede recuperar. {removing.rating === 1 ? 'Su estrella sigue' : `Sus ${removing.rating} estrellas siguen`} contando.</p>
          <button className="button destructive solid" type="button" disabled={pending} onClick={() => remove(removing)}>Sí, borrar</button>
          <button className="button secondary" type="button" data-first onClick={(e) => e.currentTarget.closest('dialog')?.close()}>No, volver</button>
        </Dialog>
      )}
    </section>
  );
}
