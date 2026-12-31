// Lo que la aplicación espera encontrar en un servidor se prepara antes de cargar su código.
import { Buffer } from 'buffer';
import '../../app/globals.css';
import './demo.css';

globalThis.Buffer = Buffer;
globalThis.demoEnv = {
  DATABASE_URL: 'postgres://demo@localhost/demo', PHOTOS_DIR: '/fotos', MAIL_DIR: '/correos', PROXY_HOPS: '1',
  SITE_URL: location.origin + import.meta.env.BASE_URL.replace(/\/$/, ''),
};
import('./app.jsx').then((app) => app.start()).catch((error) => {
  console.error(error);
  const box = document.getElementById('demo-loading');
  if (box) box.innerHTML = '<strong>EventFlow</strong><p>No se ha podido abrir la demo en este navegador. Prueba a recargar o usa una versión reciente de Chrome, Edge, Firefox o Safari, sin el modo privado.</p>';
});
