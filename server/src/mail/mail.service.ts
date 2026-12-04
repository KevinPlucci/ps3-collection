import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, Config } from '../config';
import { ENVIO_MAIL, EnvioMail } from './envio';
import { plantilla } from './plantilla';

/** Los mails de la cuenta: qué dicen. Quién los entrega lo decide EnvioMail. */
@Injectable()
export class MailService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(ENVIO_MAIL) private readonly envio: EnvioMail,
  ) {}

  confirmarCuenta(to: string, link: string): Promise<void> {
    return this.envio.enviar({
      to, link,
      subject: 'Confirmá tu cuenta de Mi Colección PS3',
      html: plantilla({
        titulo: 'Confirmá tu cuenta',
        texto: '¡Gracias por registrarte! Confirmá tu email para empezar a armar tu colección — se sincroniza sola en todos tus dispositivos.',
        boton: 'Confirmar mi cuenta',
        link,
        pie: 'Si no creaste esta cuenta, podés ignorar este correo.<br>Este link vence en 24&nbsp;horas.',
        sitio: this.config.frontUrl,
      }),
    });
  }

  recuperarPassword(to: string, link: string): Promise<void> {
    return this.envio.enviar({
      to, link,
      subject: 'Cambiá tu contraseña de Mi Colección PS3',
      html: plantilla({
        titulo: 'Cambiá tu contraseña',
        texto: 'Pediste cambiar la contraseña de tu cuenta. Tocá el botón para elegir una nueva.',
        boton: 'Elegir contraseña nueva',
        link,
        pie: 'Si no lo pediste vos, ignorá este correo: tu contraseña sigue igual.<br>Este link vence en 1&nbsp;hora.',
        sitio: this.config.frontUrl,
      }),
    });
  }
}
