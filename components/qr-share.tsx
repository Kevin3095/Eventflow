'use client';

import { useState } from 'react';
import { Icon } from '@/components/icon';
import { qrCells } from '@/lib/qr';

/** El QR como imagen y su enlace. La imagen se hace en el propio navegador. */
export function QrShare({ url, file }: { url: string; file: string }) {
  const [state, setState] = useState<{ ok: boolean; text: string }>();

  function download() {
    const cells = qrCells(url);
    const unit = Math.ceil(1000 / cells.length);
    const canvas = Object.assign(document.createElement('canvas'), { width: cells.length * unit, height: cells.length * unit });
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#0e2a47';
    cells.forEach((row, y) => row.forEach((dark, x) => { if (dark) context.fillRect(x * unit, y * unit, unit, unit); }));
    canvas.toBlob((blob) => {
      if (!blob) return setState({ ok: false, text: 'No se ha podido crear la imagen.' });
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      setState({ ok: true, text: 'Imagen descargada.' });
    });
  }
  async function copy() {
    const done = await navigator.clipboard?.writeText(url).then(() => true, () => false) ?? false;
    setState(done ? { ok: true, text: 'Enlace copiado.' } : { ok: false, text: `No se ha podido copiar. Es este: ${url}` });
  }

  return (
    <div className="stack">
      <p>Abre la página para apuntarse.</p>
      <button className="button secondary" type="button" onClick={download}><Icon name="download" />Descargar imagen</button>
      <button className="button secondary" type="button" onClick={copy}><Icon name="link" />Copiar enlace</button>
      <div aria-live="polite">{state && <p className={`notice ${state.ok ? 'ok' : 'error'}`}>{state.text}</p>}</div>
    </div>
  );
}
