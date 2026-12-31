import { Menu, X } from 'lucide-react';
import type { Ref } from 'react';

/**
 * Botón redondo del menú fluido: las rayas se convierten en una «×». Adaptado de «Fluid menu»,
 * de @deepaksslibra en 21st.dev. Las opciones que caen desde él son las de `.sidebar-body`.
 */
export function FluidToggle({ open, controls, onToggle, ref }: { open: boolean; controls: string; onToggle: () => void; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button ref={ref} className="fluid-toggle" type="button" aria-label="Menú" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <Menu aria-hidden="true" /><X aria-hidden="true" />
    </button>
  );
}
