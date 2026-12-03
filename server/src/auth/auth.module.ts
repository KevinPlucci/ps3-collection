import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { CONFIG, Config } from '../config';
import { MailService } from '../mail/mail.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CuentaController } from './cuenta.controller';
import { GoogleService } from './google.service';
import { JwtGuard } from './jwt.guard';

@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [CONFIG],
      useFactory: (config: Config) => ({
        secret: config.jwtSecret,
        signOptions: { expiresIn: `${config.accessTtlMin}m`, issuer: 'ps3-collection' },
        verifyOptions: { issuer: 'ps3-collection', algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController, CuentaController],
  providers: [AuthService, GoogleService, MailService, { provide: APP_GUARD, useClass: JwtGuard }],
  exports: [AuthService, MailService],
})
export class AuthModule {}
