import { Controller, DynamicModule, Get, Global, Inject, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { sql } from 'drizzle-orm';
import { AuthModule } from './auth/auth.module';
import { Publico } from './auth/decoradores';
import { CatalogoController } from './catalogo/catalogo.controller';
import { CatalogoService } from './catalogo/catalogo.service';
import { CONFIG, Config } from './config';
import { DatosController } from './datos/datos.controller';
import { DatosService } from './datos/datos.service';
import { DB, Db, DbModule } from './db/db.module';
import { Fetch } from './psn/psn';
import { FETCH, PsnController } from './psn/psn.controller';
import { VideosController } from './psn/videos.controller';

@Controller()
class SaludController {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Para el healthcheck del contenedor: responde si la base responde. */
  @Publico() @Get('salud')
  async salud() {
    await this.db.execute(sql`select 1`);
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
  /** fetchFn: en los tests, un PSN/YouTube falso. */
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
      ],
      controllers: [SaludController, CatalogoController, DatosController, PsnController, VideosController],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }, CatalogoService, DatosService],
    };
  }
}
