import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import pista from '@/app/images/pista.jpg';
import { LoginForm } from '@/components/login-form';
import { getOrganizer } from '@/lib/auth';

export const metadata: Metadata = { title: 'Acceso' };

export default async function LoginPage() {
  if (await getOrganizer()) redirect('/panel');
  return (
    <div className="login">
      <div className="login-side">
        <Image src={pista} alt="" fill sizes="(min-width: 56rem) 50vw, 100vw" loading="eager" />
        <Link href="/" className="logo">EventFlow</Link>
        <p>Organiza. <br />Llena la pista.</p>
      </div>
      <main className="login-main">
        <h1>Acceso de organizadores</h1>
        <LoginForm />
        <Link href="/">Volver a las actividades</Link>
      </main>
    </div>
  );
}
