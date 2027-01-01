import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="narrow">
      <h1>Página no encontrada</h1>
      <p>La dirección no existe o el evento se ha eliminado.</p>
      <Link className="button" href="/?vista=lista">Ver actividades</Link>
    </main>
  );
}
