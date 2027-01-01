import Image from 'next/image';
import type { ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { QUICK } from '@/lib/scene-photos';

/** Pantallas de acceso: el complejo de noche con el lema y, al lado, el formulario. */
export const LoginLayout = ({ slogan, children }: { slogan: ReactNode; children: ReactNode }) => (
  <div className="login">
    <div className="login-side">
      <Image src={QUICK.noche} alt="" fill sizes="(min-width: 56rem) 72vw, 100vw" loading="eager" />
      <Logo />
      <p>{slogan}</p>
    </div>
    <main className="login-main">{children}</main>
  </div>
);
