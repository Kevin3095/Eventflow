import Link from 'next/link';

/** Página no encontrada, sin la zona principal: dentro de la web o del panel ya la pone su marco. */
export const Missing = ({ href = '/?vista=lista', link = 'Ver actividades' }: { href?: string; link?: string }) => (
  <>
    <h1>Página no encontrada</h1>
    <p>La dirección no existe o el evento se ha eliminado.</p>
    <Link className="button" href={href}>{link}</Link>
  </>
);
