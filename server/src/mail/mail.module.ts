import { Module } from '@nestjs/common';
import { CONFIG, Config } from '../config';
import { FETCH, Fetch } from '../common/fetch';
import { BuzonMemoria, ENVIO_MAIL, EnvioBrevo, EnvioMail, EnvioResend } from './envio';
import { MailService } from './mail.service';

@Module({
  providers: [
    MailService,
    {
      provide: ENVIO_MAIL,
      inject: [CONFIG, FETCH],
      useFactory: ({ mail }: Config, fetchFn: Fetch): EnvioMail => {
        switch (mail.proveedor) {
          case 'brevo': return new EnvioBrevo(mail.apiKey!, mail.from, fetchFn);
          case 'resend': return new EnvioResend(mail.apiKey!, mail.from, fetchFn);
          default: return new BuzonMemoria();
        }
      },
    },
  ],
  exports: [MailService, ENVIO_MAIL],
})
export class MailModule {}
