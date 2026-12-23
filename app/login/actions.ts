'use server';

import { redirect } from 'next/navigation';
import { login, logout } from '@/lib/auth';

export async function loginAction(_: string | null, formData: FormData): Promise<string | null> {
  const email = String(formData.get('email') ?? '');
  const password = String(formData.get('password') ?? '');
  if (!email || !password || password.length > 200) return 'Introduce tu correo y tu contraseña.';
  if (!(await login(email, password))) return 'Correo o contraseña incorrectos.';
  redirect('/panel');
}

export async function logoutAction() {
  await logout();
  redirect('/login');
}
