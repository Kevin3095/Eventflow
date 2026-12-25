import type { Metadata } from 'next';
import { LoginLayout } from '@/components/login-layout';
import { ResetForm } from '@/components/reset-form';
import { mailMode } from '@/lib/mail';

export const metadata: Metadata = { title: 'Recuperar el acceso' };
export const dynamic = 'force-dynamic';

export default function ResetPage() {
  return <LoginLayout slogan={<>Organiza. <br />Llena la pista.</>}><ResetForm local={mailMode() === 'folder'} /></LoginLayout>;
}
