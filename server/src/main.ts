import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { AppModule } from './app.module';
import { cargarConfig, Config } from './config';
import { migrar } from './db/migrar';
import type { Fetch } from './common/fetch';
import { reconocerProxy } from './common/proxy';

/** Arma la app con todo lo de producción (también la usan los tests). */
export async function crearApp(config: Config, fetchFn?: Fetch): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.con(config, fetchFn), {
    logger: process.env.NODE_ENV === 'test' ? false : undefined,
    bodyParser: false,
  });
  // detrás del proxy (Caddy): la IP real del cliente para el límite de pedidos
  app.set('trust proxy', 1);
  // la web llega por el proxy de Cloudflare: ahí la IP real viene en un header firmado
  app.use(reconocerProxy(config));
  app.useBodyParser('json', { limit: '2mb' });
  app.use(helmet());
  app.enableCors({
    origin: config.corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 86_400,
  });
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    stopAtFirstError: true,
  }));
  app.enableShutdownHooks();
  return app;
}

if (require.main === module) {
  (async () => {
    // en desarrollo, server/.env; en el contenedor las variables vienen de docker compose
    if (existsSync('.env')) process.loadEnvFile('.env');
    const config = cargarConfig();
    await migrar(config.databaseUrl);
    const app = await crearApp(config);
    await app.listen(config.port);
    console.log(`API escuchando en el puerto ${config.port}`);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
