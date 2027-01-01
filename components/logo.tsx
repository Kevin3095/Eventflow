import Link from 'next/link';

const Mark = () => (
  <>
    <svg viewBox="0 0 40 36" width="36" height="33" aria-hidden="true"><path d="M12 2h27l-3 8H17c-3 0-5 1-6 4h22l-3 8H8l-1 4h22l-3 8H1L7 9c1-4 2-7 5-7Z" fill="currentColor" /></svg>
    <span>EventFlow</span>
  </>
);

/** `plain`: sin enlace, para el pie. En el panel lleva a Inicio. */
export const Logo = ({ plain, href = '/' }: { plain?: boolean; href?: string }) => (plain ? <span className="brand"><Mark /></span> : <Link href={href} className="brand"><Mark /></Link>);
