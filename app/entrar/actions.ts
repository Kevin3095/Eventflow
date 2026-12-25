'use server';

import { redirect } from 'next/navigation';
import { acceptInvitation } from '@/lib/auth';
import { allowAttempt, clientAddress } from '@/lib/rate-limit';

export async function acceptAction(_: string | null, formData: FormData): Promise<string | null> {
  const text = (name: string) => String(formData.get(name) ?? '');
  const password = text('password');
  if (password.length < 12 || password.length > 200) return 'Usa una contraseña de 12 a 200 caracteres.';
  if (password !== text('repeat')) return 'Las dos contraseñas no coinciden.';
  if (!await allowAttempt(`invitacion:ip:${await clientAddress()}`, 30)) return 'Demasiados intentos. Espera 10 minutos y vuelve a probar.';
  if (!(await acceptInvitation(text('token'), password))) return 'Este enlace ya no sirve. Pide uno nuevo a quien te dio el acceso.';
  redirect('/panel');
}
