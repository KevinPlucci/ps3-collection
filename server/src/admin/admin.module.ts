import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogoModule } from '../catalogo/catalogo.module';
import { AdminCatalogoService } from './admin-catalogo.service';
import { AdminForoService } from './admin-foro.service';
import { AdminUsuariosService } from './admin-usuarios.service';
import { AdminController } from './admin.controller';
import { RegistroAdmin } from './registro.service';

@Module({
  imports: [AuthModule, CatalogoModule],
  controllers: [AdminController],
  providers: [AdminUsuariosService, AdminForoService, AdminCatalogoService, RegistroAdmin],
})
export class AdminModule {}
