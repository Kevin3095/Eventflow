import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import pista from '@/app/images/pista.jpg';

/** Pantallas de acceso: una foto con el lema y, al lado, el formulario. */
export const LoginLayout = ({ slogan, children }: { slogan: ReactNode; children: ReactNode }) => (
  <div className="login">
    <div className="login-side">
      <Image src={pista} alt="" fill sizes="(min-width: 56rem) 50vw, 100vw" loading="eager" />
      <Link href="/" className="logo">EventFlow</Link>
      <p>{slogan}</p>
    </div>
    <main className="login-main">{children}</main>
  </div>
);
