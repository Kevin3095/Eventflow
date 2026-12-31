import { createRoot } from 'react-dom/client';
import { purge } from '../../lib/maintenance';
import { sendPending } from '../../lib/mail';
import { DemoBar } from './bar.jsx';
import { isStored, openDatabase, reset, save } from './database.js';
import { Screen, startRouter } from './router.jsx';
import { seed } from './seed.js';
import { openFiles } from './shims/node-fs.js';

export async function start() {
  const [found] = await Promise.all([openDatabase(), openFiles()]);
  if (found === 'old') {
    await reset();
    return location.reload();
  }
  if (found === 'empty') await seed();
  else await purge();
  await sendPending();
  await save();
  await startRouter();
  document.getElementById('demo-loading').remove();
  const root = document.createElement('div');
  document.body.prepend(root);
  createRoot(root).render(<><DemoBar /><Screen /></>);

  setInterval(() => void sendPending().then(save), 60_000);
  // Con dos pestañas abiertas manda la última que guarda: la otra se vuelve a cargar al mirarla.
  let old = false;
  window.addEventListener('storage', (e) => { if (isStored(e)) old = true; });
  document.addEventListener('visibilitychange', () => { if (old && !document.hidden) location.reload(); });
}
