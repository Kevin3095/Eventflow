import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import pista from '@/app/images/pista.jpg';
import { RoleBadge } from '@/components/access-badge';
import { InvitationForm } from '@/components/invitation-form';
import { getInvitation, getOrganizer } from '@/lib/auth';
import { list } from '@/lib/event-options';

// El enlace es secreto: ni buscadores ni otras webs deben conocerlo. El título no lleva datos personales
// porque aparece en la vista previa de WhatsApp. Con «no-referrer», el formulario fallaría sin JavaScript.
export const metadata: Metadata = { title: 'Tu acceso', referrer: 'same-origin', robots: { index: false, follow: false } };

export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invitation, current] = await Promise.all([getInvitation(token), getOrganizer()]);
  return (
    <div className="login">
      <div className="login-side">
        <Image src={pista} alt="" fill sizes="(min-width: 56rem) 50vw, 100vw" loading="eager" />
        <Link href="/" className="logo">EventFlow</Link>
        <p>Te damos la bienvenida</p>
      </div>
      <main className="login-main">
        {invitation ? (
          <>
            <h1>{invitation.fullName}</h1>
            <p className="invited">{invitation.email}<br /><RoleBadge role={invitation.role} /> {list(invitation.centers)}</p>
            {current && <p className="notice">En este navegador ha entrado {current.fullName}. Al guardar, se cambiará a esta cuenta.</p>}
            <InvitationForm token={token} email={invitation.email} />
          </>
        ) : (
          <>
            <h1>Este enlace ya no sirve</h1>
            <p>Se ha usado, ha caducado o se ha sustituido por otro. Pide uno nuevo a quien te dio el acceso.</p>
            <Link href="/login">Ya tengo contraseña: entrar</Link>
          </>
        )}
      </main>
    </div>
  );
}
