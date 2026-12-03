import { Inject, Injectable, Logger } from '@nestjs/common';
import { CONFIG, Config } from '../config';

export interface Mail {
  to: string;
  subject: string;
  html: string;
  /** el link del mail, para el log de desarrollo y los tests */
  link: string;
}

const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Mismo diseño que supabase/email-templates. */
function plantilla(titulo: string, texto: string, boton: string, link: string, pie: string, sitio: string): string {
  const url = escapar(link);
  return `<div style="background:#0f1115;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;">
  <table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#181c24;border:1px solid #2a3040;border-radius:16px;overflow:hidden;">
    <tr><td style="padding:32px 28px;text-align:center;">
      <div style="font-size:40px;line-height:1;margin-bottom:8px;">🎮</div>
      <h1 style="margin:0 0 4px;color:#e8eaf0;font-size:20px;">Mi Colección <span style="color:#8ab4ff;">PS3</span></h1>
      <p style="color:#8b93a7;font-size:13px;margin:0 0 24px;">Catálogo físico mundial de PlayStation 3</p>
      <h2 style="color:#e8eaf0;font-size:17px;margin:0 0 12px;">${titulo}</h2>
      <p style="color:#c3c9d6;font-size:14px;line-height:1.6;margin:0 0 24px;">${texto}</p>
      <a href="${url}" style="display:inline-block;background:linear-gradient(120deg,#2b62c4,#5b3fb8);color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:13px 32px;border-radius:10px;">${boton}</a>
      <p style="color:#6b7280;font-size:12px;line-height:1.6;margin:24px 0 0;">${pie}</p>
    </td></tr>
  </table>
  <p style="text-align:center;color:#4b5160;font-size:11px;margin-top:16px;">Mi Colección PS3 · ${escapar(sitio)}</p>
</div>`;
}

/**
 * Emails de la cuenta por Resend (API HTTP). Sin RESEND_API_KEY no manda
 * nada: escribe el link en el log, para desarrollar sin cuenta de mail.
 */
@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);
  /** últimos mails "enviados" sin Resend (los usan los tests) */
  readonly enviados: Mail[] = [];

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  confirmarCuenta(to: string, link: string): Promise<void> {
    return this.enviar({
      to, link,
      subject: 'Confirmá tu cuenta de Mi Colección PS3',
      html: plantilla('Confirmá tu cuenta',
        '¡Gracias por registrarte! Confirmá tu email para empezar a armar tu colección — se sincroniza sola en todos tus dispositivos.',
        'Confirmar mi cuenta', link,
        'Si no creaste esta cuenta, podés ignorar este correo.<br>Este link vence en 24&nbsp;horas.',
        this.config.frontUrl),
    });
  }

  recuperarPassword(to: string, link: string): Promise<void> {
    return this.enviar({
      to, link,
      subject: 'Cambiá tu contraseña de Mi Colección PS3',
      html: plantilla('Cambiá tu contraseña',
        'Pediste cambiar la contraseña de tu cuenta. Tocá el botón para elegir una nueva.',
        'Elegir contraseña nueva', link,
        'Si no lo pediste vos, ignorá este correo: tu contraseña sigue igual.<br>Este link vence en 1&nbsp;hora.',
        this.config.frontUrl),
    });
  }

  private async enviar(mail: Mail): Promise<void> {
    const key = this.config.mail.resendKey;
    if (!key) {
      this.enviados.push(mail);
      if (this.enviados.length > 50) this.enviados.shift();
      this.log.log(`[sin RESEND_API_KEY] mail a ${mail.to}: ${mail.subject} → ${mail.link}`);
      return;
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.config.mail.from, to: [mail.to], subject: mail.subject, html: mail.html }),
    });
    if (!res.ok) {
      this.log.error(`Resend respondió ${res.status}: ${await res.text().catch(() => '')}`);
      throw new Error('No se pudo enviar el email.');
    }
  }
}
