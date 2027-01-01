import type { Metadata } from 'next';
import Link from 'next/link';
import { enterAccount } from '@/app/(public)/mis-actividades/actions';
import { getLogin } from '@/lib/participant';
import { ACCOUNT } from '@/lib/participant-links';

// El enlace es secreto: ni buscadores ni otras webs deben conocerlo.
export const metadata: Metadata = { title: 'Entrar', referrer: 'same-origin', robots: { index: false, follow: false } };

export default async function EnterPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const email = await getLogin(token);
  if (!email) {
    return (
      <section className="wrap section notices-page">
        <h1>Este enlace ya no sirve</h1>
        <p>Solo funciona una vez y durante una hora.</p>
        <Link className="button" href={ACCOUNT}>Pedir otro</Link>
      </section>
    );
  }
  return (
    <section className="wrap section notices-page">
      <h1>Ya casi estás</h1>
      <p>Vas a entrar como <b>{email}</b>. Este navegador te recordará durante 30 días.</p>
      <form action={enterAccount}><input type="hidden" name="token" value={token} /><button className="button">Entrar</button></form>
      <p className="hint">¿Es un ordenador compartido? Cierra la sesión al terminar, en «Mis datos».</p>
    </section>
  );
}
