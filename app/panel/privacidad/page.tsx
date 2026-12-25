import type { Metadata } from 'next';
import { Occupancy } from '@/components/occupancy';
import { FailedMail, PrivacyForm, RetentionForm } from '@/components/data-settings';
import { requireAdmin } from '@/lib/auth';
import { formatDate, formatLong, list } from '@/lib/event-options';
import { MAIL_LIMIT, mailMode } from '@/lib/mail';
import { MAIL_KINDS } from '@/lib/mail-templates';
import { getDataSettings } from '@/lib/privacy';
import { storageLimit } from '@/lib/storage';

export const metadata: Metadata = { title: 'Privacidad y copias' };

const MB = 1024 ** 2;
const size = (bytes: number) => (bytes >= 1000 * MB ? `${(bytes / MB / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} GB`
  : `${(bytes / MB).toLocaleString('es-ES', { maximumFractionDigits: bytes < 10 * MB ? 1 : 0 })} MB`);

export default async function DataPage() {
  const admin = await requireAdmin();
  const data = await getDataSettings(admin.id);
  const missing = [!data.name && 'el responsable de los datos', !data.email && 'su correo', !data.keepRegistrations && 'cuánto se guardan']
    .filter((text): text is string => Boolean(text));
  const mail = mailMode();
  const limit = storageLimit();
  const used = Number(data.photoBytes);
  const old = data.backupAt && Date.now() - data.backupAt.getTime() > 8 * 864e5;
  return (
    <>
      <div>
        <h1>Privacidad y copias</h1>
        <p className="subtitle">Solo lo ve la administración general</p>
      </div>
      {missing.length > 0 && (
        <section className="call" aria-labelledby="falta">
          <div>
            <h2 id="falta">La web sigue en modo de prueba</h2>
            <p>Falta decidir {list(missing)}. Hasta entonces, el formulario pide usar solo datos inventados.</p>
          </div>
        </section>
      )}
      <div className="data-settings">
        <div>
          <section className="card stack">
            <div><h2>Responsable de los datos</h2><p className="hint">Aparece en la página de privacidad y en el formulario.</p></div>
            <PrivacyForm name={data.name ?? ''} email={data.email ?? ''} />
          </section>
          <section className="card stack">
            <div><h2>Cuánto se guardan</h2><p className="hint">El borrado es automático y no se puede deshacer. Las cifras de las estadísticas se conservan.</p></div>
            <RetentionForm registrations={data.keepRegistrations} log={data.keepLog} />
          </section>
        </div>
        <div>
          <section className="card stack">
            <h2>Copia de seguridad</h2>
            {data.backupAt ? (
              <p><b>Última copia: {formatLong(data.backupAt)}</b><br />Base de datos y {data.backupPhotos === 1 ? '1 foto' : `${data.backupPhotos} fotos`}. Guardada en tu ordenador.</p>
            ) : <p className="notice warning">Todavía no se ha hecho ninguna copia.</p>}
            {old && <p className="notice warning">Hace más de una semana. Toca hacer otra.</p>}
            <p className="hint">Haz una por semana. Se hace desde tu ordenador, abriendo «Hacer copia» en la carpeta de EventFlow.</p>
          </section>
          <section className="card stack">
            <div><h2>Correos</h2><p className="hint">{mail === 'real' ? `Enviados hoy: ${data.sentToday} de ${MAIL_LIMIT}`
              : mail === 'folder' ? 'Modo de prueba: no se envía ninguno. Se guardan en la carpeta «.local/correos» de EventFlow.'
                : 'Sin configurar: no se envía ninguno.'}</p></div>
            {data.failed.map((m) => <FailedMail key={m.id} id={m.id} to={m.to} text={`${MAIL_KINDS[m.kind]}, ${formatDate.format(new Date(m.at))}. Tres intentos.`} />)}
          </section>
          <section className="card stack">
            <h2>Espacio para fotos</h2>
            {limit !== null && <Occupancy taken={used} capacity={limit} />}
            <p><b>{size(used)}{limit !== null && ` de ${size(limit)}`}</b><br /><span className="muted">{limit === null ? 'Están en este ordenador.'
              : 'Al llenarse no se podrán subir más fotos. Las que ya están se seguirán viendo.'}</span></p>
          </section>
        </div>
      </div>
    </>
  );
}
