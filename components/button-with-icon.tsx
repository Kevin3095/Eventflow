import { LoaderCircle, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties, MouseEventHandler } from 'react';

type Props = {
  text: string;
  icon: LucideIcon;
  iconPosition?: 'left' | 'right';
  variant?: 'primary' | 'secondary' | 'dark' | 'bright';
  size?: 'sm' | 'md' | 'lg';
  /** Grados que gira el icono al cruzar. 45 para flechas; 90 para un «+», que con 45 parecería una «×». */
  turn?: number;
  /** Elegido: por ejemplo, un filtro puesto. */
  active?: boolean;
  disabled?: boolean;
  loading?: boolean;
  loadingText?: string;
  className?: string;
} & (
  | { href: string; onClick?: never; type?: never }
  /** `onClick` solo puede darse desde un componente de cliente. */
  | { href?: never; onClick?: MouseEventHandler<HTMLButtonElement>; type?: 'button' | 'submit' }
);

/**
 * Botón de llamada a la acción: al pasar el cursor, el círculo del icono cruza al otro lado.
 * Adaptado de «button-01» de Shadcn Space (licencia MIT). Para el resto de acciones, la clase `button`.
 */
export function ButtonWithIcon({
  text, icon, iconPosition = 'right', variant = 'primary', size = 'md', turn = 45,
  active, disabled = false, loading = false, loadingText = 'Un momento…', className = '', href, onClick, type = 'button',
}: Props) {
  const Shown = loading ? LoaderCircle : icon;
  const off = disabled || loading;
  const common = {
    className: `icon-button ${variant} ${size} ${iconPosition} ${loading ? 'loading' : ''} ${className}`.replace(/\s+/g, ' ').trim(),
    style: { '--turn': `${turn}deg` } as CSSProperties,
    'aria-busy': loading || undefined,
  };
  const content = (
    <>
      <span className="icon-button-text">{loading ? loadingText : text}</span>
      <span className="icon-button-knob" aria-hidden="true"><Shown /></span>
    </>
  );
  if (href === undefined) return <button {...common} type={type} disabled={off} aria-pressed={active} onClick={onClick}>{content}</button>;
  // Un enlace no se puede desactivar: sin dirección deja de serlo, pero se sigue anunciando.
  if (off) return <a {...common} role="link" aria-disabled="true">{content}</a>;
  return <Link {...common} href={href} aria-current={active ? 'true' : undefined}>{content}</Link>;
}
