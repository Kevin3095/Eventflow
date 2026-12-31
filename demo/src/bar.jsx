// Lo único que no es de la aplicación: el aviso de demo, las cuentas de prueba y los correos que se habrían enviado.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { login } from '../../lib/auth';
import { reset, save } from './database.js';
import { follow, navigate, usePathname } from './router.jsx';
import { ACCOUNTS, PASSWORD } from './seed.js';
import { fileBytes, listFiles, onFiles } from './shims/node-fs.js';

const countMails = () => listFiles('/correos').length;

export function DemoBar() {
  const path = usePathname();
  const mails = useSyncExternalStore(onFiles, countMails);
  const [busy, setBusy] = useState(false);

  async function enter(email) {
    setBusy(true);
    await login(email, PASSWORD);
    await save();
    await navigate('/panel');
    setBusy(false);
  }
  async function restart() {
    if (!window.confirm('¿Volver a los datos de ejemplo? Se borrará lo que hayas cambiado en este navegador.')) return;
    setBusy(true);
    await reset();
    window.location.assign(import.meta.env.BASE_URL);
  }

  return (
    <aside className="demo-bar" aria-label="Demo">
      <p><b>Demo</b> Todo es inventado y se guarda solo en este navegador. No escribas datos reales.</p>
      <div>
        <a href="/demo/correos">Correos ({mails})</a>
        <button type="button" disabled={busy} onClick={restart}>Reiniciar</button>
      </div>
      {path === '/login' && (
        <div className="demo-accounts">
          <span>Entrar sin contraseña como:</span>
          {ACCOUNTS.map(({ email, label }) => <button key={email} type="button" disabled={busy} onClick={() => enter(email)}>{label}</button>)}
        </div>
      )}
    </aside>
  );
}

const read = (name) => {
  const html = new TextDecoder().decode(fileBytes(name));
  const [, to = '', subject = ''] = html.match(/<!-- Para: (.*?) · Asunto: (.*?) -->/s) ?? [];
  return { name, html, to, subject };
};

/** Los correos no salen de aquí. Se enseñan porque algunos llevan el enlace privado de cada persona. */
export function DemoMail() {
  return <Mailbox />;
}
function Mailbox() {
  useSyncExternalStore(onFiles, countMails);
  const mails = listFiles('/correos').sort().reverse().map(read);
  const [open, setOpen] = useState(null);
  const chosen = mails.find((m) => m.name === open);
  useEffect(() => { if (open) document.getElementById('demo-mail')?.scrollIntoView({ block: 'nearest' }); }, [open]);
  return (
    <main className="wrap section demo-mails">
      <h1>Correos de la demo</h1>
      <p>Estos correos no se han enviado a nadie. Ábrelos para ver lo que recibiría cada persona y usar sus enlaces.</p>
      <p><a href="/">Ir a la web</a> · <a href="/panel">Ir al panel</a></p>
      {mails.length === 0 && <p className="card">Todavía no hay ninguno. Apúntate a una actividad y aparecerá aquí.</p>}
      <div className="demo-mailbox">
        <ul>{mails.map((m) => (
          <li key={m.name}><button type="button" aria-pressed={m.name === open} onClick={() => setOpen(m.name)}><b>{m.subject}</b><span>Para {m.to}</span></button></li>
        ))}</ul>
        {chosen && (
          <iframe id="demo-mail" title={chosen.subject} sandbox="allow-same-origin" srcDoc={chosen.html} onLoad={(e) => {
            e.currentTarget.contentDocument.addEventListener('click', (event) => {
              const link = event.target.closest('a[href]');
              if (!link) return;
              event.preventDefault();
              if (!follow(link.href)) window.open(link.href, '_blank', 'noreferrer');
            });
          }} />
        )}
      </div>
    </main>
  );
}
