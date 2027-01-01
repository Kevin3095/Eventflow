// Texto de cada correo. Sin imágenes, tipografías ni seguimiento: nada se pide a otro servidor al abrirlos.
// También se usa en el navegador, para la vista previa.
import { formatMoment, formatWhen, isEmail, lines, list, roleLabel, type Role } from './event-options';

export type MailKind = EditableKind | 'message' | 'new' | 'places' | 'subscribe' | 'access' | 'reset' | 'login';
export const MAIL_KINDS: Record<MailKind, string> = {
  confirmed: 'Inscripción confirmada', waiting: 'Lista de espera', promoted: 'Plaza conseguida', released: 'Plaza liberada',
  changed: 'Cambio en la actividad', reminder: 'Recordatorio', cancelled: 'Actividad cancelada', review: 'Opinión', message: 'Mensaje',
  new: 'Nueva actividad', places: 'Quedan plazas', subscribe: 'Confirmar los avisos', access: 'Acceso al panel', reset: 'Contraseña nueva', login: 'Entrar en Mis actividades',
};

export type MailText = { subject: string; title: string; body: string };
export type EditableKind = 'confirmed' | 'waiting' | 'promoted' | 'released' | 'changed' | 'reminder' | 'cancelled' | 'review';
/** Textos que puede cambiar la administración. Admiten {nombre}, {actividad} y {centro}. */
export const ORIGINAL: Record<EditableKind, MailText> = {
  confirmed: { subject: 'Tienes plaza en {actividad}', title: 'Estás dentro', body: 'Tu plaza está confirmada.' },
  waiting: { subject: 'Estás en la lista de espera de {actividad}', title: 'Aún no tienes plaza', body: 'Si se libera una plaza y te toca, será tuya y te escribiremos.' },
  promoted: { subject: 'Ya tienes plaza en {actividad}', title: 'Ya tienes plaza', body: 'Se ha liberado una plaza y te tocaba a ti. No tienes que hacer nada más.' },
  released: { subject: 'Has liberado tu plaza en {actividad}', title: 'Plaza liberada', body: 'Ya no estás en esta actividad. Gracias por avisar.' },
  // El asunto y el título dicen qué ha cambiado: no se pueden escribir de antemano.
  changed: { subject: '', title: '', body: 'Si guardaste la actividad en tu calendario, cámbiala allí también.' },
  reminder: { subject: 'Mañana: {actividad}', title: 'Mañana tienes plan', body: 'Te esperamos mañana.' },
  cancelled: { subject: 'Cancelada: {actividad}', title: 'Actividad cancelada', body: 'Esta actividad no se va a celebrar. No tienes que hacer nada.' },
  review: { subject: '¿Qué tal fue? {actividad}', title: '¿Qué te ha parecido?', body: 'Gracias por venir. ¿Nos cuentas qué tal fue? Es menos de un minuto.' },
};
/** Si el correo sale con retraso el mismo día, decir «mañana» sería un error. */
const TODAY: MailText = { subject: 'Hoy: {actividad}', title: 'Hoy tienes plan', body: 'Te esperamos hoy.' };
export const INSERTS = { nombre: 'Nombre', actividad: 'Actividad', centro: 'Centro' } as const;

/** Un correo que ha llegado su turno, con los datos de este momento. */
export type MailData = {
  kind: MailKind; fullName: string; eventId?: string | null; eventName: string; startsAt: Date; endsAt: Date; location: string; contact: string;
  centerName: string; whatToBring: string; place: number | null; role: Role; centers: string[];
  /** Solo si ha cambiado la actividad: lo que la persona sabía y lo que vale ahora. */
  before?: Facts | null; nowFacts?: Facts | null;
  /** Lo que ha escrito quien organiza: el asunto y el mensaje, o el motivo si se cancela. */
  subject: string; body: string;
  /** Solo en los anuncios. */
  spots: number | null; opensAt: Date | null;
  /** La actividad es hoy. */
  today: boolean;
  /** Texto cambiado por la administración. */
  custom: MailText | null;
  /** Varias fechas de la misma actividad en un solo correo, cada una con su enlace. */
  dates?: { place: number | null; before: Facts | null; facts: Facts; link: string }[];
};
/** Fechas en formato ISO. */
type Facts = { startsAt: string; endsAt: string; location: string; centerId: string; centerName: string };
type Paragraph = string | [label: string, text: string];
type Text = {
  subject: string; title: string; lead: string[]; event?: boolean; button: [label: string, url: string];
  after: Paragraph[]; foot: string; privacy?: boolean; unsubscribe?: string;
};

const whenOf = (f: Facts) => formatWhen(new Date(f.startsAt), new Date(f.endsAt));
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

/** Qué ha cambiado, para el asunto y para mostrar el dato anterior tachado. */
function changes({ before: b, nowFacts: n }: Pick<MailData, 'before' | 'nowFacts'>) {
  if (!b || !n) return { what: 'Cambio', title: 'Ha cambiado la actividad' };
  const day = dayOf(b.startsAt) !== dayOf(n.startsAt);
  const when = whenOf(b) !== whenOf(n);
  const place = b.location !== n.location;
  const center = b.centerId !== n.centerId;
  const [what, title] = [when, place, center].filter(Boolean).length > 1 ? ['Cambios', 'Hay cambios']
    : when ? day ? ['Cambio de fecha', 'Cambia la fecha'] : ['Cambio de hora', 'Cambia la hora']
      : place ? ['Cambio de lugar', 'Cambia el lugar'] : ['Cambio de centro', 'Cambia el centro organizador'];
  return { what, title, when: when ? whenOf(b) : '', place: place ? b.location : '', center: center ? [n.centerName, b.centerName] : null };
}

const HOURS = { access: 'durante 7 días', reset: 'durante 1 hora' };
const notMe = (what: string) => `Alguien se apuntó con esta dirección. Si no fuiste tú, pulsa el botón y ${what}.`;

const SHOW_QR = 'Al llegar, enseña el QR que verás con el botón.';
const SHOW_QR_DATES = 'Al llegar, enseña el QR que verás en el enlace de ese día.';

const spotsLeft = (n: number) => (n === 1 ? 'Queda 1 plaza' : `Quedan ${n} plazas`);

/** El mismo aviso para varias fechas: una persona recibe un solo correo. */
function writeDates(m: MailData, dates: NonNullable<MailData['dates']>, site: string, text: (kind: EditableKind) => Omit<MailText, 'body'> & { body: string[] }): Text {
  const count = `${dates.length} fechas`;
  const hello = `Hola, ${m.fullName}.`;
  const common = { event: true, privacy: true, button: ['Ver todas las fechas', `${site}/eventos/${m.eventId}`] as [string, string] };
  const personal = 'Cada fecha tiene su enlace y se puede dejar por separado. Son personales: no reenvíes este correo.';
  if (m.kind === 'cancelled') {
    const t = text('cancelled');
    return {
      ...common, subject: `${t.subject} (${count})`, title: t.title, lead: [`${hello} Estas fechas no se van a celebrar. No tienes que hacer nada.`],
      after: [...(m.body ? [['Motivo:', m.body] as Paragraph] : []), 'Si las guardaste en tu calendario, bórralas también allí.'], foot: 'Te escribimos porque te apuntaste a esta actividad.',
    };
  }
  if (m.kind === 'changed') {
    const found = dates.map((d) => changes({ before: d.before, nowFacts: d.facts }));
    const same = found.every((f) => f.what === found[0].what);
    return {
      ...common, subject: `${same ? found[0].what : 'Cambios'}: ${m.eventName} (${count})`, title: same ? found[0].title : 'Hay cambios',
      lead: [`${hello} Conservas tu sitio en todas: no tienes que apuntarte otra vez.`], after: [...text('changed').body, personal],
      foot: 'Alguien se apuntó con esta dirección. Si no fuiste tú, deja cada fecha desde su enlace.',
    };
  }
  const waiting = dates.filter((d) => d.place).length;
  const t = text(waiting === dates.length ? 'waiting' : 'confirmed');
  return {
    ...common, subject: `${t.subject} (${count})`, title: t.title,
    lead: waiting === dates.length ? [`${hello} Estás en la lista de espera de estas fechas.`]
      : [`${hello} ${waiting ? `Tienes plaza en ${dates.length - waiting === 1 ? '1 fecha' : `${dates.length - waiting} fechas`} y esperas en ${waiting === 1 ? 'otra' : `otras ${waiting}`}.` : t.body[0]}`, ...(waiting ? [] : t.body.slice(1))],
    after: [...(waiting === dates.length ? t.body : waiting ? ['Si se libera una plaza y te toca, será tuya y te escribiremos.', SHOW_QR_DATES] : [SHOW_QR_DATES]), personal],
    foot: 'Alguien se apuntó con esta dirección. Si no fuiste tú, deja cada fecha desde su enlace.',
  };
}

function write(m: MailData, site: string, link: string): Text {
  const hello = m.fullName ? `Hola, ${m.fullName}.` : 'Hola.';
  const fill = (text: string) => text.replace(/\{(nombre|actividad|centro)\}/g, (_, key: keyof typeof INSERTS) =>
    ({ nombre: m.fullName, actividad: m.eventName, centro: m.centerName })[key]);
  const own = (kind: EditableKind) => {
    const { subject, title, body } = kind === 'reminder' && m.today ? TODAY : (kind === m.kind && m.custom) || ORIGINAL[kind];
    return { subject: fill(subject), title: fill(title), body: lines(fill(body)) };
  };
  /** El saludo y el mensaje, en el mismo párrafo. */
  const greet = ([first, ...rest]: string[]) => [`${hello} ${first}`, ...rest];
  const mine: [string, string] = ['Ver mi inscripción', link];
  const others: [string, string] = ['Ver otras actividades', `${site}/#actividades`];
  if (m.dates) return writeDates(m, m.dates, site, own);
  switch (m.kind) {
    case 'confirmed': { const t = own('confirmed'); return {
      ...t, lead: greet(t.body), event: true, button: mine, privacy: true, foot: notMe('libera la plaza'),
      after: [SHOW_QR, 'Desde ahí puedes añadirla al calendario, ver cómo llegar o liberar tu plaza si no puedes venir.',
        'El botón es personal. No reenvíes este correo: quien lo tenga puede liberar tu plaza.'],
    }; }
    case 'waiting': { const t = own('waiting'); return {
      ...t, lead: [`${hello} Eres la ${m.place}.ª persona de la lista de espera.`], event: true,
      button: ['Ver mi puesto', link], privacy: true, foot: notMe('sal de la lista'), after: t.body,
    }; }
    case 'promoted': { const t = own('promoted'); return {
      ...t, lead: greet(t.body), event: true, button: mine, privacy: true, foot: notMe('libera la plaza'),
      after: [SHOW_QR, '¿Ya no puedes venir? Libérala desde el botón para que venga la siguiente persona.'],
    }; }
    case 'released': { const t = own('released'); return {
      ...t, lead: greet(t.body), event: true, button: others, privacy: true, after: [],
      foot: `Si no la liberaste tú, contacta con la organización: ${m.contact}.`,
    }; }
    case 'changed': {
      const { what, title } = changes(m);
      return {
        subject: `${what}: ${m.eventName}`, title, event: true, button: mine, privacy: true,
        lead: [`${hello} ${m.place ? `Sigues en la lista de espera, en el puesto ${m.place}.` : 'Conservas tu plaza: no tienes que apuntarte otra vez.'}`],
        after: [m.place ? '¿Ya no te interesa? Sal de la lista desde el botón.' : '¿No puedes venir? Libera tu plaza desde el botón para que venga otra persona.',
          ...own('changed').body],
        foot: notMe(m.place ? 'sal de la lista' : 'libera la plaza'),
      };
    }
    case 'reminder': { const t = own('reminder'); const bring = lines(m.whatToBring); return {
      ...t, lead: greet(t.body), event: true, button: mine, privacy: true, foot: notMe('libera la plaza'),
      after: [...(bring.length ? [['Qué llevar:', bring.join(', ')] as Paragraph] : []), SHOW_QR,
        ['¿No puedes venir?', 'Libera tu plaza desde el botón para que venga otra persona.']],
    }; }
    case 'cancelled': { const t = own('cancelled'); return {
      ...t, lead: greet(t.body), event: true, button: others, privacy: true, foot: 'Te escribimos porque te apuntaste a esta actividad.',
      after: [...(m.body ? [['Motivo:', m.body] as Paragraph] : []), 'Si la guardaste en tu calendario, bórrala también allí.'],
    }; }
    case 'review': { const t = own('review'); return {
      ...t, lead: greet(t.body), event: true, button: ['Dar mi opinión', link], privacy: true,
      after: ['Quien organiza la verá sin tu nombre.'], foot: 'Te escribimos una sola vez porque viniste a esta actividad.',
    }; }
    case 'message': return {
      subject: m.subject, title: 'Mensaje de la organización', lead: [hello, ...lines(m.body)], event: true, button: mine, privacy: true,
      foot: 'Te escribimos porque te apuntaste a esta actividad.',
      after: isEmail(m.contact) ? ['Puedes responder a este correo: le llegará a quien organiza.'] : [],
    };
    case 'new':
    case 'places': {
      const isNew = m.kind === 'new';
      return {
        subject: `${MAIL_KINDS[m.kind]}: ${m.eventName}`, title: MAIL_KINDS[m.kind], event: true, privacy: true, unsubscribe: link, after: [],
        lead: [`${hello} ${isNew ? `Hay una actividad nueva en ${m.centerName}.` : 'Aún puedes apuntarte.'} ${spotsLeft(m.spots ?? 0)}.`,
          ...(m.opensAt ? [`La inscripción se abre el ${formatMoment(m.opensAt)}.`] : []), ...lines(m.body)],
        button: [m.opensAt ? 'Ver la actividad' : 'Ver y apuntarme', `${site}/eventos/${m.eventId}`],
        foot: 'Recibes este correo porque pediste avisos de actividades nuevas.',
      };
    }
    case 'subscribe': return m.centers.length ? {
      subject: 'Confirma que quieres recibir avisos', title: 'Un último paso', privacy: true,
      lead: [`${hello} Has pedido que te avisemos de las actividades nuevas de ${list(m.centers)}.`],
      button: ['Sí, quiero avisos', link], after: ['Hasta que lo confirmes no te enviaremos ninguno.'],
      foot: 'Si no lo has pedido tú, no hagas nada: no te enviaremos avisos.',
    } : {
      subject: 'Ya recibes avisos', title: 'Ya recibes avisos', privacy: true,
      lead: [`${hello} Has vuelto a pedir avisos de actividades nuevas y ya los tenías.`],
      button: ['Ver mis avisos', link], after: ['Desde ahí puedes cambiar los centros o dejar de recibirlos.'],
      foot: 'Si no lo has pedido tú, no hagas nada: no cambia nada.',
    };
    case 'access': return {
      subject: 'Te han dado acceso a EventFlow', title: 'Elige tu contraseña',
      lead: [`${hello} Ya puedes entrar en el panel como ${roleLabel(m.role)}${m.centers.length ? ` de ${list(m.centers)}` : ''}.`],
      button: ['Elegir contraseña', link], after: [`El botón funciona una sola vez, ${HOURS.access}. Si caduca, pide otro a la administración.`],
      foot: 'Si no esperabas este correo, no hagas nada: sin contraseña nadie puede entrar.',
    };
    case 'reset': return {
      subject: 'Cambia tu contraseña de EventFlow', title: 'Cambia tu contraseña', lead: ['Has pedido una contraseña nueva para entrar en el panel.'],
      button: ['Elegir contraseña nueva', link], after: [`El botón funciona una sola vez, ${HOURS.reset}. Al cambiarla se cierran las sesiones abiertas.`],
      foot: 'Si no lo has pedido tú, no hagas nada: tu contraseña sigue siendo la misma.',
    };
    case 'login': return {
      subject: 'Tu enlace para entrar en EventFlow', title: 'Entra en tus actividades', lead: ['Hola. Pulsa el botón para ver tus plazas y tu historial.'], privacy: true,
      button: ['Entrar', link], after: ['El enlace sirve una sola vez y caduca en una hora.'],
      foot: 'Si no lo has pedido tú, no hagas nada: nadie puede entrar sin este correo.',
    };
  }
}

/** Datos inventados para ver un correo antes de que exista. */
export const SAMPLE: MailData = {
  kind: 'confirmed', fullName: 'Persona Ficticia Uno', eventName: 'Baloncesto al aire libre', startsAt: new Date('2027-01-15T17:30:00Z'),
  endsAt: new Date('2027-01-15T19:30:00Z'), location: 'Pista exterior municipal', contact: 'eventos@example.com', centerName: 'Centro de ejemplo',
  whatToBring: 'agua\nropa de abrigo', place: null, role: 'organizer', centers: [], subject: '', body: '', spots: null, opensAt: null, today: false, custom: null,
};

// Los nombres los escribe cualquiera: sin esto podrían meter su propio contenido en el correo.
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const p = (text: Paragraph) => `<p style="margin:0 0 16px">${typeof text === 'string' ? esc(text) : `<b>${esc(text[0])}</b> ${esc(text[1])}`}</p>`;
const flat = (text: Paragraph) => (typeof text === 'string' ? text : text.join(' '));

export function renderMail(m: MailData, site: string, link: string): { subject: string; html: string; text: string } {
  const written = write(m, site, link);
  const t = { ...written, subject: written.subject.replace(/\s+/g, ' ').trim() };
  const [label, url] = t.button;
  const when = t.event && !m.dates ? formatWhen(m.startsAt, m.endsAt) : '';
  const contact = t.event && m.kind !== 'released' && m.kind !== 'review' ? `Contacto: ${m.contact}` : '';
  const old = m.kind === 'changed' && !m.dates ? changes(m) : null;
  const was = (text?: string) => (text ? `<br><span style="color:#4d6073">Antes: <s>${esc(text)}</s></span>` : '');
  const [center, oldCenter] = old?.center ?? [];
  const dates = (m.dates ?? []).map((d) => ({
    when: whenOf(d.facts), location: d.facts.location, old: m.kind === 'changed' ? changes({ before: d.before, nowFacts: d.facts }) : null,
    center: d.before && d.before.centerId !== d.facts.centerId && m.kind === 'changed' ? d.facts.centerName : '',
    state: m.kind === 'cancelled' ? 'Cancelada' : d.place ? `En espera, puesto ${d.place}` : 'Tienes plaza', link: m.kind === 'cancelled' ? '' : d.link, see: d.place ? 'Ver mi puesto' : 'Ver mi inscripción',
  }));
  const privacy = t.privacy ? `${site}/privacidad` : '';
  // Tablas y estilos en cada elemento: es lo único que entienden todos los programas de correo.
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(t.subject)}</title></head>
<body style="margin:0;background:#e8edf1">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8edf1"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#0e2a47;text-align:left">
<tr><td style="background:#0e2a47;color:#ffffff;padding:16px 24px;font-size:20px;font-weight:bold">EventFlow</td></tr>
<tr><td style="background:#22c9bf;padding:24px"><h1 style="margin:0;font-size:32px;line-height:1.1">${esc(t.title)}</h1></td></tr>
<tr><td style="padding:24px 24px 12px">${t.lead.map(p).join('\n')}${m.dates ? `
<p style="margin:0 0 12px"><b style="font-size:20px">${esc(m.eventName)}</b>${contact && `<br><span style="color:#4d6073">${esc(contact)}</span>`}</p>
${dates.map((d) => `<div style="border-left:5px solid #22c9bf;padding-left:16px;margin:0 0 16px"><b>${esc(d.when)}</b>${was(d.old?.when)}<br>${esc(d.location)}${was(d.old?.place)}${d.center && `<br>Centro: ${esc(d.center)}`}<br>${d.state}${d.link && ` · <a href="${esc(d.link)}" style="color:#0b6f6a;font-weight:bold">${d.see}</a>`}</div>`).join('\n')}` : t.event ? `
<div style="border-left:5px solid #22c9bf;padding-left:16px;margin:0 0 20px"><b style="font-size:20px">${esc(m.eventName)}</b><br>${esc(when)}${was(old?.when)}<br>${esc(m.location)}${was(old?.place)}${center ? `<br>Centro: ${esc(center)}${was(oldCenter)}` : ''}${contact && `<br><span style="color:#4d6073">${esc(contact)}</span>`}</div>` : ''}
<p style="margin:0 0 20px"><a href="${esc(url)}" style="display:inline-block;background:#0b6f6a;color:#ffffff;font-size:17px;font-weight:bold;text-decoration:none;padding:15px 24px;border-radius:8px">${esc(label)}</a></p>
${t.after.map(p).join('\n')}</td></tr>
<tr><td style="border-top:1px solid #d5dfe5;padding:18px 24px;font-size:14px;color:#4d6073">${esc(t.foot)}${privacy && `<br><a href="${esc(privacy)}" style="color:#0b6f6a">Cómo usamos tus datos</a>`}${t.unsubscribe ? `<br><a href="${esc(t.unsubscribe)}" style="color:#0b6f6a;font-weight:bold">No quiero más avisos</a>` : ''}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [t.title, ...t.lead, m.dates ? [m.eventName, contact, ...dates.map((d) => ['', d.when, d.old?.when && `Antes: ${d.old.when}`, d.location, d.old?.place && `Antes: ${d.old.place}`,
    d.center && `Centro: ${d.center}`, d.state, d.link && `${d.see}: ${d.link}`].filter((x, i) => !i || x).join('\n'))].filter(Boolean).join('\n') : t.event && [m.eventName, when, old?.when && `Antes: ${old.when}`, m.location, old?.place && `Antes: ${old.place}`,
    center && `Centro: ${center}. Antes: ${oldCenter}`, contact].filter(Boolean).join('\n'),
    `${label}: ${url}`, ...t.after.map(flat), t.foot, privacy && `Cómo usamos tus datos: ${privacy}`,
    t.unsubscribe && `No quiero más avisos: ${t.unsubscribe}`].filter(Boolean).join('\n\n');
  return { subject: t.subject, html, text };
}
