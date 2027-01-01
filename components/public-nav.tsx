'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/icon';
import { LIST_URL } from '@/lib/finder';

/** Menú de la web pública. En el móvil se pliega; sin JavaScript queda siempre abierto. */
export function PublicNav({ account }: { /** Se puede entrar en «Mis actividades»: hace falta poder enviar correos. */ account: boolean }) {
  const pathname = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const close = () => setOpenAt(null);
  return (
    <>
      <button className="menu-button" type="button" aria-expanded={open} aria-controls="menu-publico"
        onClick={() => setOpenAt(open ? null : pathname)}><Icon name="menu" />Menú</button>
      <nav id="menu-publico" className={open ? 'open' : undefined} aria-label="Principal">
        <Link href={`${LIST_URL}#actividades`} onClick={close}>Actividades</Link>
        <Link href={`${LIST_URL}#como-funciona`} onClick={close}>Cómo funciona</Link>
        {account && <Link href="/mis-actividades" onClick={close}>Mis actividades</Link>}
        <Link href="/panel" className="outlined" onClick={close}>Organizadores</Link>
      </nav>
      <noscript><style>{'.topbar .menu-button { display: none } .topbar nav { display: flex }'}</style></noscript>
    </>
  );
}
