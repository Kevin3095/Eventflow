'use client';

import { useEffect, useState, useTransition, type FormEvent } from 'react';
import { countExpired, retryEmail, savePrivacy, saveRetention, type SaveState } from '@/app/panel/privacidad/actions';
import { Dialog } from '@/components/dialog';

const Result = ({ state, pending }: { state: SaveState; pending: boolean }) => (
  <div aria-live="polite">
    {!pending && state.message && <p className="notice error">{state.message}</p>}
    {!pending && state.ok && <p className="notice ok">{state.ok}</p>}
  </div>
);

export function PrivacyForm({ name, email }: { name: string; email: string }) {
  const [state, setState] = useState<SaveState>({});
  const [pending, startTransition] = useTransition();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(async () => setState(await savePrivacy(data)));
  }
  return (
    <form className="stack" onSubmit={submit}>
      <div className="field"><label htmlFor="name">Organización</label><input id="name" name="name" required maxLength={200} defaultValue={name} autoComplete="off" /></div>
      <div className="field"><label htmlFor="email">Correo para peticiones</label><input id="email" name="email" type="email" required maxLength={254} defaultValue={email} autoComplete="off" /></div>
      <Result state={state} pending={pending} />
      <button className="button" disabled={pending}>Guardar</button>
    </form>
  );
}

const people = (n: number) => (n === 1 ? '1 persona' : `${n} personas`);
const OPTIONS = [6, 12, 24];

export function RetentionForm({ registrations, log }: { registrations: number | null; log: number | null }) {
  const [keep, setKeep] = useState(registrations ?? 12);
  const [keepLog, setKeepLog] = useState(log ?? 12);
  const [affected, setAffected] = useState<number | null>();
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<SaveState>({});
  const [pending, startTransition] = useTransition();

  // Antes de guardar se dice a cuántas personas afecta.
  useEffect(() => {
    let current = true;
    setAffected(undefined);
    void countExpired(keep).then((n) => { if (current) setAffected(n); });
    return () => { current = false; };
  }, [keep, state]);

  const save = () => {
    setAsking(false);
    startTransition(async () => setState(await saveRetention(keep, keepLog, affected ?? 0)));
  };
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (affected) setAsking(true); else save(); }}>
      <div className="field">
        <label htmlFor="keep">Datos de participantes</label>
        <select id="keep" value={keep} onChange={(e) => setKeep(Number(e.target.value))}>
          {OPTIONS.map((n) => <option key={n} value={n}>{n} meses tras la actividad</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="keepLog">Registro de actividad del panel</label>
        <select id="keepLog" value={keepLog} onChange={(e) => setKeepLog(Number(e.target.value))}>
          {OPTIONS.map((n) => <option key={n} value={n}>{n} meses</option>)}
        </select>
      </div>
      <p role="status"><b>{affected === undefined ? 'Calculando a cuántas personas afecta…' : affected === null ? 'No se ha podido calcular a cuántas personas afecta. Recarga la página.'
        : affected === 0 ? 'Con este plazo, hoy no se borrarían datos de nadie.' : `Con este plazo, hoy se borrarían los datos de ${people(affected)}.`}</b></p>
      {registrations === null && <p className="hint">Aún no hay ningún plazo guardado: no se borra nada solo.</p>}
      <Result state={state} pending={pending} />
      <button className="button" disabled={pending || typeof affected !== 'number'}>Guardar plazos</button>
      {asking && (
        <Dialog title="¿Borrar datos ahora?" onClose={() => setAsking(false)}>
          <p>Al guardar se borrarán el nombre y el correo de <b>{people(affected ?? 0)}</b> en actividades de hace más de {keep} meses. Las cifras no cambian.</p>
          <p><b>No se puede deshacer.</b></p>
          <button className="button destructive solid" type="button" onClick={save}>Sí, guardar y borrar</button>
          <button className="button secondary" type="button" data-first onClick={() => setAsking(false)}>No, volver</button>
        </Dialog>
      )}
    </form>
  );
}

export function FailedMail({ id, to, text }: { id: number; to: string; text: string }) {
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  return (
    <div className="failed-mail">
      <div><b>No se pudo enviar a {to}</b><p className="hint">{text}</p>{message && <p className="field-error" role="alert">{message}</p>}</div>
      <button className="button secondary" type="button" disabled={pending}
        onClick={() => startTransition(async () => setMessage((await retryEmail(id)).message ?? ''))}>Reintentar<span className="sr-only"> el correo a {to}</span></button>
    </div>
  );
}
