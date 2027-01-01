'use client';

import { useState } from 'react';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icon';

const close = (e: { currentTarget: HTMLElement }) => e.currentTarget.closest('dialog')?.close();

const LISTS = [
  ['excel', 'Excel', 'Nombre, correo, centro, asistencia y hora de llegada'],
  ['pdf', 'PDF para imprimir', 'Nombre, centro y una casilla para marcar a mano'],
  ['csv', 'CSV', 'El archivo de siempre, para otros programas'],
] as const;

export function DownloadList({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="button secondary" type="button" onClick={() => setOpen(true)}><Icon name="download" /><span>Descargar<span className="wide-only"> lista</span></span></button>
      {open && (
        <Dialog title="Descargar lista" onClose={() => setOpen(false)}>
          {LISTS.map(([path, name, text]) => (
            <a key={path} className="option" href={`/panel/eventos/${eventId}/inscritos/${path}`} download onClick={close}>
              <Icon name="file" /><span><b>{name}</b><small>{text}</small></span></a>
          ))}
          <p className="hint">Lleva datos personales: guárdala solo mientras la necesites. Queda anotado en Actividad.</p>
          <button className="button secondary" type="button" onClick={close}>Cancelar</button>
        </Dialog>
      )}
    </>
  );
}

export function DownloadReport({ scope, query }: { scope: string; query: string }) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<'pdf' | 'excel'>('pdf');
  return (
    <>
      <button className="button" type="button" onClick={() => setOpen(true)}><Icon name="download" />Descargar informe</button>
      {open && (
        <Dialog title="Descargar informe" onClose={() => setOpen(false)}>
          <p>{scope}</p>
          <fieldset className="choices">
            <legend>Formato</legend>
            {([['pdf', 'PDF, para enseñar'], ['excel', 'Excel, para trabajar']] as const).map(([key, label]) => (
              <label key={key} className="choice"><input type="radio" name="formato" checked={format === key} onChange={() => setFormat(key)} />{label}</label>
            ))}
          </fieldset>
          <p className="hint">Solo cifras: no lleva nombres, correos ni comentarios.</p>
          <div className="row-actions stretch">
            <a className="button" href={`/panel/estadisticas/informe?formato=${format}&${query}`} download onClick={close}><Icon name="download" />Descargar</a>
            <button className="button secondary" type="button" onClick={close}>Cancelar</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
