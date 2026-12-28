'use client';

import { renderMail, SAMPLE, type MailData } from '@/lib/mail-templates';

/** El correo tal como llegará. Va aislado: ni sus enlaces ni sus estilos afectan a la página. */
export function MailPreview({ data }: { data: Partial<MailData> }) {
  const { subject, html } = renderMail({ ...SAMPLE, ...data }, 'https://ejemplo.invalid', 'https://ejemplo.invalid');
  return (
    <div className="mail-preview">
      <p><span className="muted">Asunto:</span> <b>{subject}</b></p>
      <iframe title="Vista previa del correo" sandbox="" srcDoc={html} />
    </div>
  );
}
