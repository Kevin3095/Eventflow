import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { list } from '@/lib/event-options';
import { sendsMail } from '@/lib/mail';
import { getPrivacy, isReady } from '@/lib/privacy';

export const metadata: Metadata = { title: 'Cómo usamos tus datos' };
// Se decide desde el panel: no puede quedar fija al construir la web.
export const dynamic = 'force-dynamic';

const Pending = ({ children }: { children: ReactNode }) => <mark className="to-decide">{children}</mark>;

export default async function PrivacyPage() {
  const privacy = await getPrivacy();
  const mail = sendsMail();
  // Solo los servicios que de verdad se están usando. Render define su propia variable.
  const services = [process.env.RENDER && 'Render (web)', process.env.SUPABASE_URL && 'Supabase (base de datos y fotos)', mail && 'Brevo (correos)']
    .filter((name): name is string => Boolean(name));
  const contact = privacy.email ? <a href={`mailto:${privacy.email}`}>{privacy.email}</a> : <Pending>correo pendiente de decidir</Pending>;
  const sections: [string, ReactNode][] = [
    ['Quién los guarda', <p key="p">{privacy.name ? <b>{privacy.name}</b> : <Pending>Organización pendiente de designar</Pending>}. Para cualquier duda o petición, escribe a {contact}.</p>],
    ['Qué guardamos', <ul key="u"><li>Tu nombre, tu correo y tu centro de trabajo.</li><li>A qué actividades te apuntas y si asistes.</li></ul>],
    ['Para qué', <ul key="u"><li>Gestionar tu plaza o tu puesto en la lista de espera.</li>{mail && <li>Escribirte sobre las actividades a las que te apuntas.</li>}<li>Llevar el control de asistencia.</li></ul>],
    ['Cuánto tiempo', <p key="p">Hasta {privacy.months ? <b>{privacy.months} meses</b> : <Pending>un plazo pendiente de decidir</Pending>} después de la actividad. Luego borramos tu nombre y tu correo, y solo quedan cifras: cuánta gente se apuntó, de qué centros y cuánta vino.</p>],
    ['Quién los ve', <div key="d"><p>Las personas que organizan las actividades de cada centro. Nunca aparecen en la web.</p><p>{services.length > 0 && `Para funcionar usamos ${list(services)}. `}No vendemos tus datos.</p></div>],
    ['Qué puedes pedir', <div key="d"><p>Ver tus datos, llevártelos, corregirlos, borrarlos, limitar su uso u oponerte. Escribe a {contact} y te contestaremos en un mes como máximo.</p><p>Si no quedas conforme, puedes reclamar ante la <a href="https://www.aepd.es">Agencia Española de Protección de Datos</a>.</p></div>],
    ['Cookies', <p key="p">Solo una, para que quien organiza mantenga su sesión abierta. Para apuntarte no usamos ninguna.</p>],
  ];
  return (
    <>
      <section className="policy-head">
        <div className="wrap">
          <h1>Cómo usamos tus datos</h1>
          <p>Los usamos para guardar tu plaza y organizar la actividad. Nada de publicidad.</p>
        </div>
      </section>
      <div className="policy">
        {!isReady(privacy) && <p className="notice warning">EventFlow está en pruebas. Usa solo datos inventados.</p>}
        {sections.map(([title, body]) => <section key={title}><h2>{title}</h2>{body}</section>)}
      </div>
    </>
  );
}
