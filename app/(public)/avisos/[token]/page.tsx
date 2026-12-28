import type { Metadata } from 'next';
import Link from 'next/link';
import { manageSubscription } from '@/app/(public)/avisos/actions';
import { list } from '@/lib/event-options';
import { getSubscription } from '@/lib/subscriptions';

// El enlace es secreto: ni buscadores ni otras webs deben conocerlo.
export const metadata: Metadata = { title: 'Tus avisos', referrer: 'same-origin', robots: { index: false, follow: false } };

const DONE: Record<string, [ok: boolean, text: string]> = {
  confirmado: [true, 'Listo. Te avisaremos cuando haya actividades nuevas.'],
  guardado: [true, 'Cambios guardados.'],
  'sin-centro': [false, 'Elige al menos un centro. Si no quieres ninguno, pulsa «No quiero más avisos».'],
  espera: [false, 'Demasiados intentos. Espera unos minutos y vuelve a probar.'],
  error: [false, 'No se ha podido completar. Inténtalo de nuevo.'],
};

export default async function SubscriptionPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ hecho?: string | string[] }>;
}) {
  const { token } = await params;
  const { hecho } = await searchParams;
  const subscription = await getSubscription(token);
  if (!subscription) {
    return (
      <section className="wrap section notices-page">
        <h1>Este enlace ya no sirve</h1>
        <p>Puede que ya hayas dejado los avisos o que no llegaras a confirmarlos a tiempo.</p>
        <Link className="button" href="/avisos">Pedir avisos</Link>
      </section>
    );
  }
  const { email, centers } = subscription;
  const pending = centers.filter((c) => c.state === 'pending');
  const done = typeof hecho === 'string' && Object.hasOwn(DONE, hecho) ? DONE[hecho] : null;
  const intent = (value: string) => ({ name: 'intent', value });
  const secret = <input type="hidden" name="token" value={token} />;
  const notice = done && !(pending.length && done[0]) && <p className={`notice ${done[0] ? 'ok' : 'error'}`} role="status">{done[1]}</p>;

  // Se confirma con un botón, no al abrir el enlace: algunos programas de correo los abren por su cuenta.
  if (pending.length) {
    return (
      <section className="wrap section notices-page">
        <h1>Un último paso</h1>
        {notice}
        <p>¿Quieres que te avisemos en <b>{email}</b> de las actividades nuevas de {list(pending.map((c) => c.name))}?</p>
        <form action={manageSubscription}>{secret}<button className="button" {...intent('confirmado')}>Sí, quiero avisos</button></form>
        <p className="hint">Si no lo has pedido tú, cierra esta página: no te enviaremos ninguno.</p>
      </section>
    );
  }
  return (
    <section className="wrap section notices-page">
      <h1>Tus avisos</h1>
      {notice}
      <p>Te avisamos en <b>{email}</b>.</p>
      {/* Con otra clave, las casillas vuelven a mostrar lo guardado. */}
      <form className="card stack" action={manageSubscription} key={centers.map((c) => c.state).join()}>
        {secret}
        <fieldset>
          <legend>¿De qué centros?</legend>
          <div className="checks">{centers.map((c) => (
            <label key={c.id}><input type="checkbox" name="centers" value={c.id} defaultChecked={c.state === 'confirmed'} />{c.name}</label>
          ))}</div>
        </fieldset>
        <button className="button" {...intent('guardado')}>Guardar</button>
      </form>
      <form className="stack" action={manageSubscription}>
        {secret}
        <button className="button destructive" {...intent('baja')}>No quiero más avisos</button>
        <p className="hint">Al dejarlos borramos tu correo de esta lista. Si tienes plaza en alguna actividad, la conservas y te seguirán llegando sus correos.</p>
      </form>
    </section>
  );
}
