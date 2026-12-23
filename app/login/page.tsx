import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/login-form';
import { getOrganizer } from '@/lib/auth';

export const metadata: Metadata = { title: 'Acceso' };

export default async function LoginPage() {
  if (await getOrganizer()) redirect('/panel');
  return (
    <main className="narrow">
      <p className="brand">EventFlow</p>
      <h1>Acceso de organizadores</h1>
      <LoginForm />
    </main>
  );
}
