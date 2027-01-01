'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { retryNotice, saveReminders, saveReviews, saveText, type NoticeState } from '@/app/panel/avisos/actions';
import { MailPreview } from '@/components/mail-preview';
import { INSERTS, MAIL_KINDS, ORIGINAL, type EditableKind, type MailText } from '@/lib/mail-templates';
import type { MailTexts, ReminderSettings } from '@/lib/notices';

export const Result = ({ state, pending }: { state: NoticeState; pending: boolean }) => (
  <div aria-live="polite">
    {!pending && state.message && <p className="notice error">{state.message}</p>}
    {!pending && state.errors && <p className="notice error">Revisa los campos marcados.</p>}
    {!pending && state.ok && <p className="notice ok">{state.ok}</p>}
  </div>
);

export function RetryNotice({ id, to }: { id: number; to: string }) {
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  return (
    <>
      <button className="button secondary" type="button" disabled={pending}
        onClick={() => startTransition(async () => setMessage((await retryNotice(id)).message ?? ''))}>Reintentar<span className="sr-only"> el correo a {to}</span></button>
      {message && <p className="field-error" role="alert">{message}</p>}
    </>
  );
}

const AUTOMATIC = {
  reminder: { save: saveReminders, check: 'Enviar recordatorios', when: 'El día antes, a las' },
  review: { save: saveReviews, check: 'Pedir opinión', when: 'El día después, a las' },
};
/** Un correo que sale solo: si se envía y a qué hora. */
export function AutomaticForm({ kind, enabled, time }: ReminderSettings & { kind: keyof typeof AUTOMATIC }) {
  const { save, check, when } = AUTOMATIC[kind];
  const id = `${kind}-time`;
  const [on, setOn] = useState(enabled);
  const [state, setState] = useState<NoticeState>({});
  const [pending, startTransition] = useTransition();
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      const chosen = new FormData(e.currentTarget).get('time');
      startTransition(async () => setState(await save(on, String(chosen ?? time))));
    }}>
      <label className="check"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
        <span><b>{check}</b><small>Se puede quitar en una actividad concreta, al crearla o editarla.</small></span></label>
      <div className="field short">
        <label htmlFor={id}>{when}</label>
        <input id={id} name="time" type="time" required defaultValue={time} disabled={!on} />
      </div>
      <Result state={state} pending={pending} />
      <button className="button" disabled={pending}>Guardar</button>
    </form>
  );
}

const WHO: Record<EditableKind, string> = {
  confirmed: 'Lo recibe quien se apunta y tiene plaza.',
  waiting: 'Lo recibe quien entra en la lista de espera. Su puesto se pone solo.',
  promoted: 'Lo recibe quien pasa de la lista de espera a tener plaza.',
  released: 'Lo recibe quien libera su plaza.',
  changed: 'Lo recibe quien tiene plaza o está en espera si cambia la fecha, la hora o el lugar. El asunto y el título dicen solos qué ha cambiado.',
  reminder: 'Lo recibe quien tiene plaza, el día antes.',
  cancelled: 'Lo recibe quien tiene plaza o está en espera si se cancela la actividad.',
  review: 'Lo recibe quien está marcado como «Asistió», el día después.',
};
const SAMPLES: Partial<Record<EditableKind, object>> = {
  waiting: { place: 3 },
  cancelled: { body: 'Se espera lluvia fuerte toda la tarde.' },
  changed: {
    before: { startsAt: '2027-01-15T16:30:00Z', endsAt: '2027-01-15T18:30:00Z', location: 'Pista exterior municipal', centerId: '1', centerName: '' },
    nowFacts: { startsAt: '2027-01-15T17:30:00Z', endsAt: '2027-01-15T19:30:00Z', location: 'Pista exterior municipal', centerId: '1', centerName: '' },
  },
};
const FIELDS = { subject: 'Asunto', title: 'Título', body: 'Mensaje' } as const;
type Field = keyof MailText;

/** `text` nulo: nadie lo ha cambiado. */
function TextEditor({ kind, text }: { kind: EditableKind; text: MailText | null }) {
  const [value, setValue] = useState<MailText>(text ?? ORIGINAL[kind]);
  const [state, setState] = useState<NoticeState>({});
  const [pending, startTransition] = useTransition();
  const fields = (Object.keys(FIELDS) as Field[]).filter((f) => f === 'body' || ORIGINAL[kind][f]);
  // El dato se añade donde estaba el cursor la última vez.
  const inputs = useRef<Partial<Record<Field, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const last = useRef<Field>('body');

  function insert(name: string) {
    const input = inputs.current[last.current];
    if (!input) return;
    const at = input.selectionStart ?? input.value.length;
    const added = `{${name}}`;
    setValue({ ...value, [last.current]: input.value.slice(0, at) + added + input.value.slice(input.selectionEnd ?? at) });
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(at + added.length, at + added.length); });
  }
  const save = (next: MailText | null) => startTransition(async () => {
    const result = await saveText(kind, next);
    if (result.ok && !next) setValue(ORIGINAL[kind]);
    setState(result);
  });

  return (
    <>
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); save(value); }}>
        <div><h2>{MAIL_KINDS[kind]}</h2><p className="hint">{WHO[kind]}</p></div>
        {fields.map((f) => {
          const common = {
            id: f, value: value[f], required: true, 'aria-invalid': state.errors?.[f] ? true : undefined,
            'aria-describedby': state.errors?.[f] ? `${f}-error` : undefined, onFocus: () => { last.current = f; },
            onChange: (e: { target: { value: string } }) => { setValue({ ...value, [f]: e.target.value }); setState({}); },
          };
          return (
            <div className="field" key={f}>
              <label htmlFor={f}>{FIELDS[f]}</label>
              {f === 'body' ? <textarea {...common} ref={(el) => { inputs.current[f] = el; }} rows={5} maxLength={1000} />
                : <input {...common} ref={(el) => { inputs.current[f] = el; }} maxLength={f === 'title' ? 80 : 150} />}
              {state.errors?.[f] && <p className="field-error" id={`${f}-error`}>{state.errors[f]}</p>}
            </div>
          );
        })}
        <div className="inserts" role="group" aria-label="Añadir un dato">
          <span>Añadir:</span>
          {Object.entries(INSERTS).map(([name, label]) => <button key={name} className="chip" type="button" onClick={() => insert(name)}>{label}</button>)}
        </div>
        <p className="hint">La fecha, el lugar, el botón y el aviso de privacidad se ponen solos: no se pueden quitar.</p>
        <Result state={state} pending={pending} />
        <div className="row-actions">
          <button className="button" disabled={pending}>Guardar texto</button>
          {text && <button className="button secondary neutral" type="button" disabled={pending} onClick={() => save(null)}>Volver al original</button>}
        </div>
      </form>
      <section className="card stack">
        <div><h2>Vista previa</h2><p className="hint">Con datos de ejemplo.</p></div>
        <MailPreview data={{ kind, ...SAMPLES[kind], custom: value }} />
      </section>
    </>
  );
}

export function MailTextsManager({ texts, kind }: { texts: MailTexts; kind: EditableKind }) {
  const router = useRouter();
  const url = (k: string) => `/panel/avisos?ver=textos&correo=${k}`;
  return (
    <div className="mail-texts">
      {/* En pantallas estrechas la lista ocuparía demasiado. */}
      <div className="field">
        <label htmlFor="which">Correo</label>
        <select id="which" value={kind} onChange={(e) => router.push(url(e.target.value), { scroll: false })}>
          {(Object.keys(ORIGINAL) as EditableKind[]).map((k) => <option key={k} value={k}>{MAIL_KINDS[k]}{texts[k] && ' (cambiado)'}</option>)}
        </select>
      </div>
      <nav className="card" aria-label="Correos">
        {(Object.keys(ORIGINAL) as EditableKind[]).map((k) => (
          <Link key={k} href={url(k)} scroll={false} aria-current={k === kind ? 'true' : undefined}>
            {MAIL_KINDS[k]}{texts[k] && <small>Cambiado</small>}
          </Link>
        ))}
      </nav>
      <TextEditor key={kind} kind={kind} text={texts[kind] ?? null} />
    </div>
  );
}
