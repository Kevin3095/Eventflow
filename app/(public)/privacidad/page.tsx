import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { list } from '@/lib/event-options';
import { sendsMail, writesMail } from '@/lib/mail';
import { getPrivacy, isReady } from '@/lib/privacy';

export const metadata: Metadata = { title: 'Cómo usamos tus datos' };
// Se decide desde el panel: no puede quedar fija al construir la web.
export const dynamic = 'force-dynamic';

const Pending = ({ children }: { children: ReactNode }) => <mark className="to-decide">{children}</mark>;

export default async function PrivacyPage() {
  const privacy = await getPrivacy();
  const mail = sendsMail();
  const announcements = writesMail();
  // Solo los servicios que de verdad se están usando. Render define su propia variable.
  const services = [process.env.RENDER && 'Render (web)', process.env.SUPABASE_URL && 'Supabase (base de datos y fotos)', mail && 'Brevo (correos)']
    .filter((name): name is string => Boolean(name));
  const contact = privacy.email ? <a href={`mailto:${privacy.email}`}>{privacy.email}</a> : <Pending>correo pendiente de decidir</Pending>;
  const sections: [string, ReactNode][] = [
    ['Quién los guarda', <p key="p">{privacy.name ? <b>{privacy.name}</b> : <Pending>Organización pendiente de designar</Pending>}. Para cualquier duda o petición, escribe a {contact}.</p>],
    ['Qué guardamos', <ul key="u"><li>Tu nombre, tu correo y tu centro de trabajo.</li><li>A qué actividades te apuntas, si asistes y a qué hora llegas si enseñas tu QR.</li><li>Tu opinión de una actividad, si quieres darla.</li>{announcements && <li>Si pides avisos: tu correo y los centros que elijas.</li>}{announcements && <li>Si entras en «Mis actividades»: tu correo, tu nombre y tu centro.</li>}</ul>],
    ['Para qué', <ul key="u"><li>Gestionar tu plaza o tu puesto en la lista de espera.</li>{mail && <li>Escribirte sobre las actividades a las que te apuntas: confirmación, recordatorio, cambios, mensajes de quien organiza y una pregunta sobre qué te ha parecido.</li>}{announcements && <li>Avisarte de actividades nuevas, solo si lo pides y lo confirmas desde tu correo.</li>}<li>Llevar el control de asistencia.</li><li>Mejorar las próximas actividades con las opiniones.</li></ul>],
    ['Cuánto tiempo', <div key="d"><p>Hasta {privacy.months ? <b>{privacy.months} meses</b> : <Pending>un plazo pendiente de decidir</Pending>} después de la actividad. Luego borramos tu nombre, tu correo y el comentario de tu opinión, y solo quedan cifras: cuánta gente se apuntó, de qué centros, cuánta vino y qué nota le dio.</p>{announcements && <p>Si pides avisos, guardamos tu correo en esa lista hasta que los dejes. Puedes hacerlo cuando quieras desde el enlace «No quiero más avisos» de cualquiera de ellos.</p>}{announcements && <p>Tu cuenta la puedes borrar tú en «Mis datos». Si no la usas, se borra con el mismo plazo.</p>}</div>],
    ['Quién los ve', <div key="d"><p>Las personas que organizan las actividades de cada centro. Nunca aparecen en la web.</p><p>Tu opinión la ven sin tu nombre, y solo cuando hay al menos tres.</p><p>{services.length > 0 && `Para funcionar usamos ${list(services)}. `}No vendemos tus datos.</p></div>],
    ['Qué puedes pedir', <div key="d"><p>Ver tus datos, llevártelos, corregirlos, borrarlos, limitar su uso u oponerte. Escribe a {contact} y te contestaremos en un mes como máximo.</p><p>Si no quedas conforme, puedes reclamar ante la <a href="https://www.aepd.es">Agencia Española de Protección de Datos</a>.</p></div>],
    ['Cookies', <p key="p">{announcements ? 'Solo dos, y solo si las necesitas: una para que quien organiza mantenga su sesión abierta y otra para recordarte durante 30 días si entras en «Mis actividades».' : 'Solo una, para que quien organiza mantenga su sesión abierta.'} Para apuntarte no usamos ninguna. Si eliges una luz fija en el mapa, la recuerda tu navegador y no nos llega.</p>],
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
