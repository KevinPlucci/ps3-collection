import { Module } from '@nestjs/common';
import { CatalogoController } from './catalogo.controller';
import { CatalogoService } from './catalogo.service';
import { CronGuard } from './cron.guard';
import { PreciosService } from './precios.service';

@Module({
  controllers: [CatalogoController],
  providers: [CatalogoService, PreciosService, CronGuard],
  exports: [CatalogoService],
})
export class CatalogoModule {}
