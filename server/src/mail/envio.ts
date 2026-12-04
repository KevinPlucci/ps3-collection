import { Logger } from '@nestjs/common';
import type { Fetch } from '../common/fetch';

export interface Mail {
  to: string;
  subject: string;
  html: string;
  /** el link del mail (para el log de desarrollo y los tests) */
  link: string;
}

/** Quién entrega los mails. Se elige por configuración (MAIL_PROVEEDOR). */
export interface EnvioMail {
  enviar(mail: Mail): Promise<void>;
}
export const ENVIO_MAIL = Symbol('ENVIO_MAIL');

/** "Nombre <email>" → partes. */
export function remitente(from: string): { name: string; email: string } {
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1], email: m[2] } : { name: 'Mi Colección PS3', email: from.trim() };
}

async function exigirOk(res: Response, quien: string, log: Logger): Promise<void> {
  if (res.ok) return;
  log.error(`${quien} respondió ${res.status}: ${await res.text().catch(() => '')}`);
  throw new Error('No se pudo enviar el email.');
}

/** Brevo: gratis 300 mails por día; alcanza con verificar el email remitente (sin dominio propio). */
export class EnvioBrevo implements EnvioMail {
  private readonly log = new Logger('Brevo');
  constructor(private readonly apiKey: string, private readonly from: string, private readonly fetchFn: Fetch = fetch) {}

  async enviar(mail: Mail): Promise<void> {
    const res = await this.fetchFn('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': this.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: remitente(this.from), to: [{ email: mail.to }], subject: mail.subject, htmlContent: mail.html }),
    });
    await exigirOk(res, 'Brevo', this.log);
  }
}

/** Resend: necesita un dominio verificado para mandar a cualquier dirección. */
export class EnvioResend implements EnvioMail {
  private readonly log = new Logger('Resend');
  constructor(private readonly apiKey: string, private readonly from: string, private readonly fetchFn: Fetch = fetch) {}

  async enviar(mail: Mail): Promise<void> {
    const res = await this.fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [mail.to], subject: mail.subject, html: mail.html }),
    });
    await exigirOk(res, 'Resend', this.log);
  }
}

/** Sin proveedor: guarda los últimos mails en memoria y escribe el link en el log. */
export class BuzonMemoria implements EnvioMail {
  private readonly log = new Logger('Mail');
  readonly enviados: Mail[] = [];

  async enviar(mail: Mail): Promise<void> {
    this.enviados.push(mail);
    if (this.enviados.length > 50) this.enviados.shift();
    this.log.log(`[sin proveedor de mail] a ${mail.to}: ${mail.subject} → ${mail.link}`);
  }
}
