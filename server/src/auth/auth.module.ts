import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { CONFIG, Config } from '../config';
import { MailModule } from '../mail/mail.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CuentaController } from './cuenta.controller';
import { CuentaService } from './cuenta.service';
import { GoogleService } from './google.service';
import { JwtGuard } from './jwt.guard';
import { LinksService } from './links.service';
import { Revocadas } from './revocadas';
import { SesionesService } from './sesiones.service';
import { PasswordsFiltradas } from './filtradas';
import { IntentosLogin } from './intentos';
import { VistaUsuario } from './usuario-publico';
import { UsuariosRepo } from './usuarios.repo';

@Module({
  imports: [
    MailModule,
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
  providers: [
    AuthService, CuentaService, SesionesService, Revocadas, IntentosLogin, PasswordsFiltradas, LinksService, GoogleService, UsuariosRepo, VistaUsuario,
    // toda ruta pide sesión salvo las @Publico()
    { provide: APP_GUARD, useClass: JwtGuard },
  ],
  exports: [CuentaService, SesionesService, UsuariosRepo, VistaUsuario],
})
export class AuthModule {}
