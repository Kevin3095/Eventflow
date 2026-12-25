'use server';

import { redirect } from 'next/navigation';
import { login, logout } from '@/lib/auth';
import { allowAttempt, clearAttempts, clientAddress } from '@/lib/rate-limit';

export async function loginAction(_: string | null, formData: FormData): Promise<string | null> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (!email || !password || email.length > 254 || password.length > 200) return 'Introduce tu correo y tu contraseña.';
  // Por dirección y por cuenta: así tampoco sirve probar la misma cuenta desde varios equipos.
  const account = `acceso:cuenta:${email}`;
  if (!await allowAttempt(`acceso:ip:${await clientAddress()}`, 30) || !await allowAttempt(account, 10)) {
    return 'Demasiados intentos. Espera 10 minutos y vuelve a probar.';
  }
  if (!(await login(email, password))) return 'Correo o contraseña incorrectos.';
  await clearAttempts(account);
  redirect('/panel');
}

export async function logoutAction() {
  await logout();
  redirect('/login');
}
