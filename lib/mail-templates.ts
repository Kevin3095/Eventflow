// Texto de cada correo. Sin imágenes, tipografías ni seguimiento: nada se pide a otro servidor al abrirlos.
import { formatWhen, list, roleLabel, type Role } from './event-options';

export type MailKind = 'confirmed' | 'waiting' | 'promoted' | 'released' | 'access' | 'reset';
export const MAIL_KINDS: Record<MailKind, string> = {
  confirmed: 'Inscripción confirmada', waiting: 'Entrada en la lista de espera', promoted: 'Plaza conseguida',
  released: 'Plaza liberada', access: 'Acceso al panel', reset: 'Contraseña nueva',
};

/** Un correo que ha llegado su turno, con los datos de este momento. */
export type MailData = {
  kind: MailKind; fullName: string; eventName: string; startsAt: Date; endsAt: Date; location: string; contact: string;
  place: number | null; role: Role; centers: string[];
};
type Text = {
  subject: string; title: string; lead: string; event?: boolean; button: [label: string, url: string];
  after: string[]; foot: string; privacy?: boolean;
};

const HOURS = { access: 'durante 7 días', reset: 'durante 1 hora' };
const notMe = (what: string) => `Alguien se apuntó con esta dirección. Si no fuiste tú, pulsa el botón y ${what}.`;

function write(m: MailData, site: string, link: string): Text {
  const hello = `Hola, ${m.fullName}.`;
  switch (m.kind) {
    case 'confirmed': return {
      subject: `Tienes plaza en ${m.eventName}`, title: 'Estás dentro', lead: `${hello} Tu plaza está confirmada.`, event: true,
      button: ['Ver mi inscripción', link], privacy: true, foot: notMe('libera la plaza'),
      after: ['Desde ahí puedes añadirla al calendario, ver cómo llegar o liberar tu plaza si no puedes venir.',
        'El botón es personal. No reenvíes este correo: quien lo tenga puede liberar tu plaza.'],
    };
    case 'waiting': return {
      subject: `Estás en la lista de espera de ${m.eventName}`, title: 'Aún no tienes plaza',
      lead: `${hello} Eres la ${m.place}.ª persona de la lista de espera.`, event: true,
      button: ['Ver mi puesto', link], privacy: true, foot: notMe('sal de la lista'),
      after: ['Si se libera una plaza y te toca, será tuya y te escribiremos.'],
    };
    case 'promoted': return {
      subject: `Ya tienes plaza en ${m.eventName}`, title: 'Ya tienes plaza',
      lead: `${hello} Se ha liberado una plaza y te tocaba a ti. No tienes que hacer nada más.`, event: true,
      button: ['Ver mi inscripción', link], privacy: true, foot: notMe('libera la plaza'),
      after: ['¿Ya no puedes venir? Libérala desde el botón para que venga la siguiente persona.'],
    };
    case 'released': return {
      subject: `Has liberado tu plaza en ${m.eventName}`, title: 'Plaza liberada',
      lead: `${hello} Ya no estás en esta actividad. Gracias por avisar.`, event: true,
      button: ['Ver otras actividades', `${site}/#actividades`], privacy: true, after: [],
      foot: `Si no la liberaste tú, contacta con la organización: ${m.contact}.`,
    };
    case 'access': return {
      subject: 'Te han dado acceso a EventFlow', title: 'Elige tu contraseña',
      lead: `${hello} Ya puedes entrar en el panel como ${roleLabel(m.role)}${m.centers.length ? ` de ${list(m.centers)}` : ''}.`,
      button: ['Elegir contraseña', link], after: [`El botón funciona una sola vez, ${HOURS.access}. Si caduca, pide otro a la administración.`],
      foot: 'Si no esperabas este correo, no hagas nada: sin contraseña nadie puede entrar.',
    };
    case 'reset': return {
      subject: 'Cambia tu contraseña de EventFlow', title: 'Cambia tu contraseña', lead: 'Has pedido una contraseña nueva para entrar en el panel.',
      button: ['Elegir contraseña nueva', link], after: [`El botón funciona una sola vez, ${HOURS.reset}. Al cambiarla se cierran las sesiones abiertas.`],
      foot: 'Si no lo has pedido tú, no hagas nada: tu contraseña sigue siendo la misma.',
    };
  }
}

// Los nombres los escribe cualquiera: sin esto podrían meter su propio contenido en el correo.
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const p = (text: string) => `<p style="margin:0 0 16px">${esc(text)}</p>`;

export function renderMail(m: MailData, site: string, link: string): { subject: string; html: string; text: string } {
  const t = write(m, site, link);
  const [label, url] = t.button;
  const when = t.event ? formatWhen(m.startsAt, m.endsAt) : '';
  const contact = t.event && m.kind !== 'released' ? `Contacto: ${m.contact}` : '';
  const privacy = t.privacy ? `${site}/privacidad` : '';
  // Tablas y estilos en cada elemento: es lo único que entienden todos los programas de correo.
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(t.subject)}</title></head>
<body style="margin:0;background:#e8edf1">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8edf1"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#0e2a47;text-align:left">
<tr><td style="background:#0e2a47;color:#ffffff;padding:16px 24px;font-size:20px;font-weight:bold">EventFlow</td></tr>
<tr><td style="background:#22c9bf;padding:24px"><h1 style="margin:0;font-size:32px;line-height:1.1">${esc(t.title)}</h1></td></tr>
<tr><td style="padding:24px 24px 12px">${p(t.lead)}${t.event ? `
<div style="border-left:5px solid #22c9bf;padding-left:16px;margin:0 0 20px"><b style="font-size:20px">${esc(m.eventName)}</b><br>${esc(when)}<br>${esc(m.location)}${contact && `<br><span style="color:#4d6073">${esc(contact)}</span>`}</div>` : ''}
<p style="margin:0 0 20px"><a href="${esc(url)}" style="display:inline-block;background:#0b6f6a;color:#ffffff;font-size:17px;font-weight:bold;text-decoration:none;padding:15px 24px;border-radius:8px">${esc(label)}</a></p>
${t.after.map(p).join('\n')}</td></tr>
<tr><td style="border-top:1px solid #d5dfe5;padding:18px 24px;font-size:14px;color:#4d6073">${esc(t.foot)}${privacy && `<br><a href="${esc(privacy)}" style="color:#0b6f6a">Cómo usamos tus datos</a>`}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [t.title, t.lead, t.event && [m.eventName, when, m.location, contact].filter(Boolean).join('\n'),
    `${label}: ${url}`, ...t.after, t.foot, privacy && `Cómo usamos tus datos: ${privacy}`].filter(Boolean).join('\n\n');
  return { subject: t.subject, html, text };
}
