'use client';

import { useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Dialog } from '@/components/dialog';
import { EventPhoto } from '@/components/event-photo';
import { Icon } from '@/components/icon';
import { MAX_PHOTO_BYTES, PHOTO_TYPES, type Photo } from '@/lib/photo-options';

const isSmall = (photo: Photo) => photo.width < 1600 || photo.height < 900;
const pixels = (photo: Photo) => `${photo.width} × ${photo.height} píxeles`;

type Props = {
  photo: Photo | null; onChange: (photo: Photo | null) => void;
  busy: boolean; onBusy: (busy: boolean) => void;
  /** Si hay varios en la misma pantalla, cada uno con el suyo. */
  id?: string; title?: string;
  /** Error del campo al guardar. */
  error?: string;
  /** Campo para describir la foto. Solo se muestra si hay foto. */
  children: ReactNode;
};

export function PhotoField({ photo, onChange, busy, onBusy, error, id = 'photo', title = 'Foto (opcional)', children }: Props) {
  const [problem, setProblem] = useState<string>();
  const [framing, setFraming] = useState(false);

  async function upload(file: File) {
    setProblem(undefined);
    if (file.size > MAX_PHOTO_BYTES) return setProblem('La foto pesa más de 10 MB. Elige otra o redúcela.');
    onBusy(true);
    try {
      const response = await fetch('/panel/fotos', { method: 'POST', body: file });
      const result = await response.json();
      if (!response.ok) return setProblem(result.error);
      onChange({ ...result, alt: '', x: 50, y: 50 });
      setFraming(true);
    } catch {
      setProblem('No se ha podido subir la foto. Comprueba la conexión e inténtalo de nuevo.');
    } finally {
      onBusy(false);
    }
  }

  const message = problem ?? error;
  return (
    <>
      <div>
        <h2>{title}</h2>
        <p className="hint" id={`${id}-hint`}>JPG, PNG o WebP de hasta 10 MB. Mejor si mide al menos 1600 × 900 píxeles.</p>
      </div>
      {photo && <div className="photo-preview"><EventPhoto photo={photo} sizes="(min-width: 80rem) 45rem, 100vw" /></div>}
      {photo && isSmall(photo) && <p className="notice warning">Mide {pixels(photo)}: puede verse borrosa en pantallas grandes.</p>}
      <div className="row-actions photo-buttons">
        {photo && <button className="button secondary" type="button" disabled={busy} onClick={() => setFraming(true)}>Ajustar encuadre</button>}
        <input id={id} type="file" className="sr-only" accept={PHOTO_TYPES} disabled={busy}
          aria-describedby={message ? `${id}-error` : `${id}-hint`} onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // Permite volver a elegir el mismo archivo.
            if (file) upload(file);
          }} />
        <label className="button secondary" htmlFor={id}><Icon name="camera" />{photo ? 'Cambiar foto' : 'Elegir foto'}</label>
        {photo && <button className="button secondary neutral" type="button" disabled={busy} onClick={() => { setProblem(undefined); onChange(null); }}>Quitar foto</button>}
      </div>
      <div aria-live="polite">
        {busy && <p className="hint">Subiendo la foto…</p>}
        {!busy && message && <p className="field-error" id={`${id}-error`}>{message}</p>}
      </div>
      {photo && children}
      {photo && <p className="hint"><a href={`/panel/fotos/${photo.id}`} download>Descargar el original</a>. En la web solo se muestran copias sin ubicación ni datos de la cámara.</p>}
      {/* Fuera del formulario: pulsar Intro en un control no debe enviarlo. */}
      {photo && framing && createPortal(
        <Framing photo={photo} onClose={() => setFraming(false)} onSave={(x, y) => { onChange({ ...photo, x, y }); setFraming(false); }} />,
        document.body,
      )}
    </>
  );
}

const PREVIEWS = [
  ['cover', 'Portada en el ordenador'], ['tile', 'Tarjeta'], ['row', 'Lista'], ['phone', 'Portada en el móvil'],
];

function Framing({ photo, onClose, onSave }: { photo: Photo; onClose: () => void; onSave: (x: number, y: number) => void }) {
  const [{ x, y }, setPoint] = useState({ x: photo.x, y: photo.y });
  const framed = { ...photo, alt: '', x, y };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const place = (at: number, start: number, size: number) => Math.round(Math.min(Math.max((at - start) / size, 0), 1) * 100);
    setPoint({ x: place(e.clientX, box.left, box.width), y: place(e.clientY, box.top, box.height) });
  };
  return (
    <Dialog title="Ajustar encuadre" onClose={onClose} wide>
      <div className="framing">
        <div className="stack">
          <p>Pulsa lo más importante de la foto o arrastra el círculo. Esa parte se verá siempre.</p>
          <div className="framing-photo" style={{ aspectRatio: `${photo.width} / ${photo.height}`, maxWidth: `calc(24rem * ${photo.width / photo.height})` }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
            onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}>
            <EventPhoto photo={framed} sizes="(min-width: 56rem) 36rem, 100vw" />
            <i style={{ left: `${x}%`, top: `${y}%` }} />
          </div>
          <div className="columns">
            {([['x', 'Posición horizontal', x], ['y', 'Posición vertical', y]] as const).map(([axis, label, value]) => (
              <div className="field" key={axis}>
                <label htmlFor={`framing-${axis}`}>{label}</label>
                <input id={`framing-${axis}`} type="range" min={0} max={100} value={value}
                  onChange={(e) => setPoint({ x, y, [axis]: Number(e.target.value) })} />
              </div>
            ))}
          </div>
          {isSmall(photo)
            ? <p className="notice warning">{pixels(photo)}: puede verse borrosa en pantallas grandes.</p>
            : <p className="ready"><Icon name="check" />{pixels(photo)}: se verá nítida en todas las pantallas</p>}
        </div>
        <div>
          <h3>Así quedará</h3>
          <div className="framing-previews">
            {PREVIEWS.map(([shape, label]) => (
              <figure key={shape} className={shape}><EventPhoto photo={framed} sizes="22rem" /><figcaption>{label}</figcaption></figure>
            ))}
          </div>
        </div>
      </div>
      <div className="buttons">
        <button className="button" type="button" onClick={() => onSave(x, y)}>Guardar encuadre</button>
        <button className="button secondary" type="button" onClick={onClose}>Cancelar</button>
      </div>
    </Dialog>
  );
}
