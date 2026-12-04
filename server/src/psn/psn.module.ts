import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PsnController } from './psn.controller';
import { VideosController } from './videos.controller';

@Module({
  imports: [AuthModule],
  controllers: [PsnController, VideosController],
})
export class PsnModule {}
