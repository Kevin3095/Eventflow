import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/login-form';
import { LoginLayout } from '@/components/login-layout';
import { getOrganizer } from '@/lib/auth';
import { mailMode } from '@/lib/mail';

export const metadata: Metadata = { title: 'Acceso' };

export default async function LoginPage() {
  if (await getOrganizer()) redirect('/panel');
  return (
    <LoginLayout slogan={<>Organiza. <br />Llena la pista.</>}>
      <h1>Acceso de organizadores</h1>
      <LoginForm />
      {mailMode() !== 'off' && <Link href="/recuperar">He olvidado mi contraseña</Link>}
      <Link href="/">Volver a las actividades</Link>
    </LoginLayout>
  );
}
