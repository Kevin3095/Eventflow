'use client';

import { useState, useSyncExternalStore, type MouseEvent } from 'react';
import { Dialog } from '@/components/dialog';
import { EventPhoto } from '@/components/event-photo';
import { Icon } from '@/components/icon';
import type { MapLinks } from '@/lib/maps';
import type { Photo } from '@/lib/photo-options';

export type EventLinksData = {
  name: string; when: string; brief: string; centerName: string; location: string; address: string | null; photo: Photo | null;
  url: string; whatsapp: string;
  /** Una actividad que se repite no cabe en una sola cita: cada plaza tiene la suya en su página. */
  calendar: { file: string; google: string } | null; map: MapLinks | null;
};

const never = () => () => {};
/** Lo que solo se sabe en el navegador. En el servidor, falso. */
const useDevice = (check: () => boolean) => useSyncExternalStore(never, check, () => false);

/** Añadir al calendario, cómo llegar y compartir. Sin JavaScript, cada botón es un enlace directo. */
export function EventLinks({ data }: { data: EventLinksData }) {
  const [open, setOpen] = useState<'calendar' | 'route' | 'share' | null>(null);
  const [copied, setCopied] = useState<boolean>();
  const isApple = useDevice(() => /Mac|iPhone|iPad|iPod/.test(navigator.platform));
  const canShare = useDevice(() => typeof navigator.share === 'function');
  const close = () => setOpen(null);
  const show = (what: typeof open) => (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    setCopied(undefined);
    setOpen(what);
  };
  const outside = { className: 'option', target: '_blank', rel: 'noreferrer', onClick: close };

  async function copy() {
    const ok = await navigator.clipboard?.writeText(data.url).then(() => true, () => false) ?? false;
    setCopied(ok);
  }

  return (
    <div className="event-links">
      {data.calendar && <a className="button secondary" href={data.calendar.file} aria-haspopup="dialog" onClick={show('calendar')}><Icon name="calendar" />Añadir al calendario</a>}
      {data.map && <a className="button secondary" href={data.map.google} target="_blank" rel="noreferrer" aria-haspopup="dialog" onClick={show('route')}><Icon name="route" />Cómo llegar</a>}
      <a className="button secondary" href={data.whatsapp} target="_blank" rel="noreferrer" aria-haspopup="dialog" onClick={show('share')}><Icon name="share" />Compartir</a>

      {open === 'calendar' && data.calendar && (
        <Dialog title="Añadir al calendario" onClose={close}>
          <dl className="pairs">
            <div><dt>Actividad</dt><dd>{data.name}</dd></div>
            <div><dt>Cuándo</dt><dd>{data.when}</dd></div>
            <div><dt>Dónde</dt><dd>{data.location}</dd></div>
            <div><dt>Aviso</dt><dd>2 horas antes</dd></div>
          </dl>
          <a className="option" href={data.calendar.file} download onClick={close}><Icon name="calendar" /><span><b>Apple, Outlook u otro</b><small>Descarga el archivo y ábrelo</small></span></a>
          <a {...outside} href={data.calendar.google}><Icon name="calendar" /><span><b>Google Calendar</b><small>Se abre en Google; el aviso lo eliges allí</small></span></a>
          <button className="button secondary neutral" type="button" onClick={close}>Cerrar</button>
        </Dialog>
      )}

      {open === 'route' && data.map && (
        <Dialog title="Cómo llegar" onClose={close}>
          <p className="destination"><Icon name="pin" /><span><b>{data.location}</b>{data.address && <span>{data.address}</span>}</span></p>
          <a {...outside} href={data.map.google}><Icon name="route" /><b>Google Maps</b></a>
          {isApple && data.map.apple && <a {...outside} href={data.map.apple}><Icon name="route" /><b>Apple Maps</b></a>}
          {data.map.waze && <a {...outside} href={data.map.waze}><Icon name="route" /><b>Waze</b></a>}
          <button className="button secondary neutral" type="button" onClick={close}>Cerrar</button>
        </Dialog>
      )}

      {open === 'share' && (
        <Dialog title="Compartir" onClose={close}>
          <div className="share-card">
            {data.photo && <EventPhoto photo={{ ...data.photo, alt: '' }} sizes="28rem" />}
            <p><b>{data.name}</b><span>{data.brief} · {data.centerName}</span></p>
          </div>
          <a {...outside} href={data.whatsapp}><Icon name="chat" /><span><b>WhatsApp</b><small>Se abre con el mensaje escrito</small></span></a>
          <button className="option" type="button" onClick={copy}><Icon name={copied ? 'check' : 'link'} /><b>{copied ? 'Enlace copiado' : 'Copiar enlace'}</b></button>
          <p className="sr-only" role="status">{copied && 'Enlace copiado.'}</p>
          {copied === false && (
            <div className="field">
              <label htmlFor="enlace">Cópialo desde aquí</label>
              <input id="enlace" readOnly value={data.url} data-first onFocus={(e) => e.currentTarget.select()} />
            </div>
          )}
          {canShare && (
            <button className="option" type="button" onClick={() => {
              navigator.share({ title: data.name, text: `${data.name}\n${data.when}`, url: data.url }).then(close, () => {}); // Se puede arrepentir.
            }}><Icon name="share" /><span><b>Más opciones</b><small>Las del propio móvil</small></span></button>
          )}
          <button className="button secondary neutral" type="button" onClick={close}>Cerrar</button>
        </Dialog>
      )}
    </div>
  );
}
