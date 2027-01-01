import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SubscribeForm } from '@/components/subscribe-form';
import { sendsMail, writesMail } from '@/lib/mail';
import { listActiveCenters } from '@/lib/public-events';
import { getPrivacy, isReady } from '@/lib/privacy';

export const metadata: Metadata = { title: 'Recibir avisos' };

export default async function SubscribePage({ searchParams }: { searchParams: Promise<{ hecho?: string | string[] }> }) {
  const [{ hecho }, centers, privacy] = await Promise.all([searchParams, listActiveCenters(), getPrivacy()]);
  if (hecho === 'baja') {
    return (
      <section className="wrap section notices-page">
        <h1>Ya no recibes avisos</h1>
        <p role="status">Hemos borrado tu correo de esta lista. Si tienes plaza en alguna actividad, la conservas.</p>
        <Link className="button" href="/?vista=lista">Ver actividades</Link>
      </section>
    );
  }
  if (!writesMail() || !centers.length) notFound();
  return (
    <section className="wrap section notices-page">
      <h1>Que no se te pase ninguna</h1>
      <p>Te escribimos cuando haya una actividad nueva en tu centro. No hace falta que te apuntes a nada.</p>
      {!isReady(privacy) && <p className="notice warning">EventFlow está en pruebas. Usa solo datos inventados.</p>}
      <SubscribeForm centers={centers} mail={sendsMail()} />
    </section>
  );
}
