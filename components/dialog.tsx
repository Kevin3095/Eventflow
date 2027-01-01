'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

/** Al abrir una ventana se empieza en lo marcado con `data-first`: `autoFocus` actúa antes de que esté abierta y no sirve. */
export const openDialog = (dialog: HTMLDialogElement | null) => {
  dialog?.showModal();
  dialog?.querySelector<HTMLElement>('[data-first]')?.focus();
};

/** Ventana de confirmación. Se abre al mostrarse; `onClose` debe retirarla. */
export function Dialog({ title, onClose, wide = false, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const id = useId();
  useEffect(() => {
    opener.current ??= document.activeElement;
    openDialog(ref.current);
    // Al retirarla sin cerrarla, el navegador no devuelve el foco a quien la abrió.
    return () => { if (document.activeElement === document.body && opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus(); };
  }, []);
  return (
    <dialog ref={ref} className={wide ? 'confirm wide' : 'confirm'} aria-labelledby={id} onClose={onClose}>
      <h2 id={id}>{title}</h2>
      {children}
    </dialog>
  );
}
