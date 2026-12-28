import { mailMode } from '@/lib/mail';

/** Mientras no haya un servicio de correo conectado, se dice siempre que nada sale de este ordenador. */
export function MailOff() {
  const mode = mailMode();
  if (mode === 'real') return null;
  return (
    <p className="notice warning"><b>Los correos aún no se envían.</b> {mode === 'folder' && 'Se guardan en este ordenador para que puedas verlos. '}Mientras tanto, avisa tú a las personas.</p>
  );
}
