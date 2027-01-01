'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore, useTransition } from 'react';
import { announce, sendMessage, type NoticeState } from '@/app/panel/avisos/actions';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icon';
import { MailPreview } from '@/components/mail-preview';
import { isEmail } from '@/lib/event-options';
import type { MailData } from '@/lib/mail-templates';
import type { AnnounceKind, Audience } from '@/lib/notices';

const MAX = 1000;
const people = (n: number) => (n === 1 ? '1 persona' : `${n} personas`);

type Props = {
  eventId: string;
  /** Datos de la actividad para la vista previa. */
  event: Partial<MailData> & { contact: string };
  audience: Audience;
  /** Correos que quedan hoy. Nulo mientras no se envíen de verdad. */
  left: number | null;
};

/** Pregunta antes de enviar. */
function Confirm({ title, subject, count, left, error, pending, onSend, onClose }: {
  title: string; subject: string; count: number; left: number | null; error?: string; pending: boolean; onSend: () => void; onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p><b>{subject}</b></p>
      <ul className="points">
        {left === null ? <li>Los correos aún no se envían: se guardarán en este ordenador.</li> : (
          <>
            <li>Una vez enviado, no se puede retirar.</li>
            <li>Hoy {left === 1 ? 'queda' : 'quedan'} <b>{left === 1 ? '1 correo' : `${left} correos`}</b> del límite gratuito.{count > left && ' Los que no quepan saldrán mañana.'}</li>
          </>
        )}
      </ul>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button" type="button" disabled={pending} onClick={onSend}>{left === null ? 'Sí, guardar' : 'Sí, enviar'}</button>
      <button className="button secondary neutral" type="button" data-first onClick={onClose}>Volver al mensaje</button>
    </Dialog>
  );
}

const Done = ({ title, eventId }: { title: string; eventId: string }) => (
  <section className="card stack" role="status">
    <h2>{title}</h2>
    <p>Puedes ver cómo va en <Link href={`/panel/avisos?actividad=${eventId}`}>Avisos</Link>.</p>
    <Link className="button secondary neutral" href={`/panel/eventos/${eventId}`}>Volver al evento</Link>
  </section>
);

function useSending() {
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<NoticeState>({});
  const [pending, startTransition] = useTransition();
  return {
    asking, state, pending,
    ask: () => { setState({}); setAsking(true); },
    close: () => setAsking(false),
    send: (action: () => Promise<NoticeState>) => startTransition(async () => {
      const result = await action();
      setState(result);
      if (result.ok) setAsking(false);
    }),
  };
}

const Body = ({ label, value, rows, required, onChange }: { label: string; value: string; rows: number; required?: boolean; onChange: (text: string) => void }) => (
  <div className="field">
    <label htmlFor="body">{label}</label>
    <textarea id="body" rows={rows} maxLength={MAX} required={required} aria-describedby="body-count" value={value} onChange={(e) => onChange(e.target.value)} />
    <p className="hint" id="body-count">{value.length} de {MAX} letras</p>
  </div>
);

export function MessageForm({ eventId, event, audience, left }: Props) {
  const [to, setTo] = useState<'active' | 'waiting'>(audience.active ? 'active' : 'waiting');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const { asking, state, pending, ask, close, send } = useSending();
  const count = audience[to];
  if (state.ok) return <Done title={left === null ? `Mensaje guardado para ${people(count)}` : `Mensaje en camino a ${people(count)}`} eventId={eventId} />;
  return (
    <div className="write">
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); ask(); }}>
        <div><h2>Mensaje</h2><p className="hint">Úsalo para lo que deban saber antes de venir.</p></div>
        <fieldset>
          <legend>Para</legend>
          <div className="pair">
            {([['active', 'Con plaza'], ['waiting', 'En espera']] as const).map(([value, label]) => (
              <label className="choice" key={value}><input type="radio" name="to" value={value} checked={to === value} disabled={!audience[value]} onChange={() => setTo(value)} />
                {label} ({audience[value]})</label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="subject">Asunto</label>
          <input id="subject" required maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <Body label="Mensaje" value={body} rows={6} required onChange={setBody} />
        <p className="muted">{isEmail(event.contact) ? `Las respuestas llegarán al contacto de la actividad: ${event.contact}.`
          : 'El contacto de la actividad no es un correo: nadie recibirá las respuestas.'}</p>
        <div className="row-actions">
          <button className="button"><Icon name="mail" />{left === null ? 'Guardar para' : 'Enviar a'} {people(count)}</button>
          <Link className="button secondary neutral" href={`/panel/eventos/${eventId}/inscritos`}>Cancelar</Link>
        </div>
      </form>
      <section className="card stack">
        <div><h2>Vista previa</h2><p className="hint">Cada persona recibe su propio correo. Nadie ve las direcciones de los demás.</p></div>
        <MailPreview data={{ ...event, kind: 'message', subject: subject || 'Asunto', body: body || 'Aquí irá tu mensaje.' }} />
      </section>
      {asking && <Confirm title={`¿${left === null ? 'Guardar para' : 'Enviar a'} ${people(count)}?`} subject={subject} count={count} left={left} error={state.message} pending={pending}
        onSend={() => send(() => sendMessage(eventId, to, subject, body, count))} onClose={close} />}
    </div>
  );
}

const never = () => () => {};

/** Para quien no recibe avisos: el enlace público, para el grupo del centro o la intranet. */
function ShareLink({ url, name }: { url: string; name: string }) {
  const [copied, setCopied] = useState<boolean>();
  const canShare = useSyncExternalStore(never, () => typeof navigator.share === 'function', () => false);
  const copy = async () => setCopied(await navigator.clipboard?.writeText(url).then(() => true, () => false) ?? false);
  return (
    <section className="card stack">
      <div><h2>Y para quien no recibe avisos</h2><p className="hint">Comparte el enlace en el grupo del centro o en la intranet.</p></div>
      <div className="row-actions">
        <button className="button secondary neutral" type="button" onClick={copy}><Icon name={copied ? 'check' : 'link'} />{copied ? 'Enlace copiado' : 'Copiar enlace'}</button>
        {canShare && <button className="button secondary neutral" type="button" onClick={() => navigator.share({ title: name, url }).catch(() => {})}><Icon name="share" />Compartir</button>}
      </div>
      <p className="sr-only" role="status">{copied && 'Enlace copiado.'}</p>
      {copied === false && <div className="field"><label htmlFor="url">Cópialo desde aquí</label><input id="url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} /></div>}
    </section>
  );
}

const KINDS: Record<AnnounceKind, string> = { new: 'Nueva actividad', places: 'Quedan plazas' };

export function AnnounceForm({ eventId, event, audience, left, url, blocked }: Props & {
  url: string;
  /** Motivo por el que no se puede avisar por correo, si lo hay. */
  blocked?: string;
}) {
  const free = (['new', 'places'] as const).filter((k) => !audience.announced.includes(k));
  const [kind, setKind] = useState<AnnounceKind>(free[0] ?? 'new');
  const [body, setBody] = useState('');
  const { asking, state, pending, ask, close, send } = useSending();
  const count = audience.subscribers;
  const share = <ShareLink url={url} name={event.eventName ?? ''} />;
  if (state.ok) return <div className="write"><Done title={left === null ? `Aviso guardado para ${people(count)}` : `Aviso en camino a ${people(count)}`} eventId={eventId} />{share}</div>;
  const reason = blocked ?? (!count ? `Todavía nadie más ha pedido avisos de ${event.centerName}. Se piden desde la portada de la web o al apuntarse a una actividad.`
    : !free.length ? 'Ya has enviado los dos avisos de esta actividad. No se pueden repetir.' : null);
  return (
    <div className="write">
      <div className="stack">
        {reason ? <section className="card stack"><h2>A quien aún no se ha apuntado</h2><p>{reason}</p></section> : (
          <form className="card stack" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <h2>A quien aún no se ha apuntado</h2>
            <div className="audience"><b>{count === 1 ? '1 persona lo recibirá' : `${people(count)} lo recibirán`}</b>
              <p>{count === 1 ? 'Ha' : 'Han'} pedido avisos de {event.centerName} y nunca se {count === 1 ? 'ha' : 'han'} apuntado a esta actividad.</p></div>
            <fieldset>
              <legend>Qué quieres decir</legend>
              <div className="pair">
                {(['new', 'places'] as const).map((k) => (
                  <label className="choice" key={k}><input type="radio" name="kind" value={k} checked={kind === k} disabled={!free.includes(k)} onChange={() => setKind(k)} />
                    <span>{KINDS[k]}{!free.includes(k) && <small>Ya enviado</small>}</span></label>
                ))}
              </div>
            </fieldset>
            <Body label="Mensaje (opcional)" value={body} rows={4} onChange={setBody} />
            <p className="muted">Cada aviso se puede enviar una vez por actividad, para no cansar a nadie.</p>
            <div className="row-actions">
              <button className="button"><Icon name="mail" />{left === null ? 'Guardar para' : 'Avisar a'} {people(count)}</button>
              <Link className="button secondary neutral" href={`/panel/eventos/${eventId}`}>Ahora no</Link>
            </div>
          </form>
        )}
        {share}
      </div>
      {!reason && (
        <section className="card stack">
          <h2>Vista previa</h2>
          <MailPreview data={{ ...event, kind, body, fullName: '' }} />
        </section>
      )}
      {asking && <Confirm title={`¿${left === null ? 'Guardar para' : 'Avisar a'} ${people(count)}?`} subject={`${KINDS[kind]}: ${event.eventName}`} count={count} left={left} error={state.message} pending={pending}
        onSend={() => send(() => announce(eventId, kind, body, count))} onClose={close} />}
    </div>
  );
}
