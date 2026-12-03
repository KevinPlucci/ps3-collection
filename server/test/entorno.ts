// Armado común de los tests e2e: la app real contra el Postgres de
// global-setup.mjs, con los servicios externos falsos de externos-falsos.ts.
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import { cargarConfig } from '../src/config';
import { crearApp } from '../src/main';
import { BuzonMemoria, ENVIO_MAIL } from '../src/mail/envio';
import { fetchFalso, GOOGLE_ID } from './externos-falsos';

export const DEMO = 'demo@ps3.test';
export const CRON_SECRET = 'c'.repeat(40);

export const ENV_TEST = {
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  JWT_SECRET: 'secreto-de-prueba-con-mas-de-32-caracteres!!',
  FRONT_URL: 'https://front.test',
  API_URL: 'https://api.test',
  CORS_ORIGINS: 'https://front.test,https://localhost',
  DEMO_EMAIL: DEMO,
  GOOGLE_CLIENT_ID: GOOGLE_ID,
  GOOGLE_CLIENT_SECRET: 'secreto-google',
  CRON_SECRET,
  PRICECHARTING_TOKEN: 'token-pc',
  LIMITES: 'false',
};

export interface Entorno {
  app: INestApplication;
  db: Client;
  mails: BuzonMemoria;
  api: () => ReturnType<typeof request>;
  cerrar: () => Promise<void>;
}

export async function crearEntorno(env: Record<string, string | undefined> = {}): Promise<Entorno> {
  const app = await crearApp(cargarConfig({ ...ENV_TEST, ...env }), fetchFalso);
  await app.init();
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  return {
    app,
    db,
    mails: app.get(ENVIO_MAIL),
    api: () => request(app.getHttpServer()),
    cerrar: async () => {
      await db.end();
      await app.close();
    },
  };
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Token del último link mandado a ese email. */
export function tokenDelMail(e: Entorno, email: string, param: 'confirmar' | 'recuperar'): string {
  const mail = [...e.mails.enviados].reverse().find((m) => m.to === email);
  const token = mail && new URL(mail.link).searchParams.get(param);
  if (!token) throw new Error(`sin mail de ${param} para ${email}`);
  return token;
}

/** Cuenta nueva, confirmada y con sesión. */
export async function cuentaNueva(e: Entorno, password = 'clave-segura-1') {
  const email = `u${randomUUID().slice(0, 8)}@ps3.test`;
  await e.api().post('/auth/registro').send({ email, password, firstName: 'Kevin' }).expect(201);
  const { body } = await e.api().post('/auth/confirmar').send({ token: tokenDelMail(e, email, 'confirmar') }).expect(200);
  return { email, password, token: body.accessToken as string, refresh: body.refreshToken as string, id: body.user.id as string };
}
