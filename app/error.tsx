'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="narrow">
      <h1>Algo ha fallado</h1>
      <p>No se ha podido cargar la página. Comprueba que la aplicación sigue en marcha e inténtalo de nuevo.</p>
      <button className="button" onClick={reset}>Reintentar</button>
    </main>
  );
}
