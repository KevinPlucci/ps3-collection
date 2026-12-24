import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogoModule } from '../catalogo/catalogo.module';
import { ForoController } from './foro.controller';
import { ForoService } from './foro.service';

@Module({
  imports: [AuthModule, CatalogoModule],
  controllers: [ForoController],
  providers: [ForoService],
})
export class ForoModule {}
