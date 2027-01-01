import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getOrganizer } from '@/lib/auth';
import { isEntryCode } from '@/lib/qr';

export const metadata: Metadata = { title: 'Tu entrada', referrer: 'same-origin', robots: { index: false, follow: false } };

/** Adonde lleva el QR de una persona. No dice nada de ella: eso solo lo ve quien pasa lista, con su sesión. */
export default async function EntryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (isEntryCode(code) && await getOrganizer()) redirect(`/panel/entrada/${code}`);
  return (
    <section className="wrap section own-out">
      <h1>Este QR es una entrada</h1>
      <p>Enséñalo al llegar a la actividad: quien organiza lo escanea para anotar que has venido.</p>
      <p>Para ver tu plaza o liberarla, usa el enlace privado que guardaste al apuntarte.</p>
      <p>¿Organizas la actividad? <Link href="/login">Entra en el panel</Link> con este navegador y vuelve a escanear el QR.</p>
    </section>
  );
}
