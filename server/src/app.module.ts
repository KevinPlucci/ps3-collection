import { Controller, DynamicModule, Get, Global, Inject, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SkipThrottle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { sql } from 'drizzle-orm';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { Publico } from './auth/decoradores';
import { CatalogoModule } from './catalogo/catalogo.module';
import { FETCH, Fetch } from './common/fetch';
import { CONFIG, Config } from './config';
import { DatosModule } from './datos/datos.module';
import { DB, Db, DbModule } from './db/db.module';
import { ForoModule } from './foro/foro.module';
import { PsnModule } from './psn/psn.module';

@SkipThrottle()
@Controller()
class SaludController {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Healthcheck completo: responde si la base responde. */
  @Publico() @Get('salud')
  async salud() {
    await this.db.execute(sql`select 1`);
    return { ok: true };
  }

  /** Solo la API, sin tocar la base (para despertar el servicio sin despertar Postgres). */
  @Publico() @Get('ping')
  ping() {
    return { ok: true };
  }
}

/** La configuración y el fetch hacia afuera, para todos los módulos. */
@Global()
@Module({})
class EntornoModule {
  static con(config: Config, fetchFn: Fetch): DynamicModule {
    return {
      module: EntornoModule,
      providers: [{ provide: CONFIG, useValue: config }, { provide: FETCH, useValue: fetchFn }],
      exports: [CONFIG, FETCH],
    };
  }
}

@Module({})
export class AppModule {
  /** fetchFn: en los tests, servicios externos falsos. */
  static con(config: Config, fetchFn: Fetch = fetch): DynamicModule {
    return {
      module: AppModule,
      imports: [
        EntornoModule.con(config, fetchFn),
        // límite general por IP; las rutas de login tienen uno más estricto
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60_000, limit: config.limitePorMinuto }],
          skipIf: () => !config.limites,
        }),
        DbModule,
        AuthModule,
        CatalogoModule,
        DatosModule,
        PsnModule,
        ForoModule,
        AdminModule,
      ],
      controllers: [SaludController],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    };
  }
}
