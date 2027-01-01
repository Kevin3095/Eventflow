'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { saveReview } from '@/app/(public)/actions';
import { Icon } from '@/components/icon';

const WORDS = ['Mal', 'Regular', 'Normal', 'Bien', 'Muy bien'];
const MAX = 500;

/** Funciona también sin JavaScript: son botones de opción y un formulario normal. */
export function ReviewForm({ token, rating, comment, removed }: { token: string; rating: number | null; comment: string; removed: boolean }) {
  const [state, action, pending] = useActionState(saveReview, {} as { message?: string });
  const [length, setLength] = useState(comment.length);
  const [chosen, setChosen] = useState(rating);
  return (
    <form action={action} className="stack review-form">
      <input type="hidden" name="token" value={token} />
      <fieldset>
        <legend>¿Qué te ha parecido?</legend>
        <div className="star-choices">
          {WORDS.map((word, i) => (
            <label key={word}><input type="radio" name="rating" value={i + 1} required defaultChecked={rating === i + 1} onChange={() => setChosen(i + 1)} />
              <Icon name="star" /><span className="sr-only">{i + 1} de 5: {word}</span></label>
          ))}
        </div>
        <p className="star-words" aria-hidden="true"><span>Mal</span><b>{chosen && chosen > 1 && chosen < 5 ? WORDS[chosen - 1] : ''}</b><span>Muy bien</span></p>
      </fieldset>
      {removed ? <p className="notice">La organización borró tu comentario. Puedes cambiar la nota.</p> : (
        <div className="field">
          <label htmlFor="comment">¿Quieres contar algo más? (opcional)</label>
          <textarea id="comment" name="comment" rows={4} maxLength={MAX} defaultValue={comment} aria-describedby="comment-hint" onChange={(e) => setLength(e.target.value.length)} />
          <p className="hint" id="comment-hint">{length} de {MAX} letras</p>
        </div>
      )}
      {state.message && <p className="notice error" role="alert">{state.message}</p>}
      <button className="button" disabled={pending}>{rating ? 'Guardar los cambios' : 'Enviar mi opinión'}</button>
      <p className="hint">Quien organiza la verá sin tu nombre. No se publica en la web. Evita escribir datos tuyos o de otras personas. <Link href="/privacidad">Cómo usamos tus datos</Link></p>
    </form>
  );
}
