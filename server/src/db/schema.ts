// Esquema de la base. Las tablas del catálogo y de datos de usuario tienen los
// mismos nombres, columnas y límites que en Supabase (supabase/migrations/):
// así seed.sql y los datos de producción se pasan sin transformar.
// Lo nuevo: users, auth_tokens y refresh_tokens reemplazan a auth.users de
// Supabase, y la RLS pasa a la API (cada consulta filtra por el user_id del token).
import { sql } from 'drizzle-orm';
import {
  bigint, boolean, char, check, date, index, integer, numeric, pgEnum, pgTable,
  primaryKey, smallint, text, timestamp, uuid,
} from 'drizzle-orm/pg-core';

export const regionEnum = pgEnum('region_t', ['NTSC-U', 'PAL', 'NTSC-J', 'NTSC-A', 'NTSC-K']);
export const conditionEnum = pgEnum('condition_t', ['sellado', 'completo', 'sin_manual', 'solo_disco']);
export const authTokenKindEnum = pgEnum('auth_token_kind', ['confirmar', 'recuperar', 'oauth']);

export const REGIONES = regionEnum.enumValues;
export const VARIANTES = ['Platinum', 'Greatest Hits', 'Essentials', 'The Best'] as const;

const ahora = () => timestamp({ withTimezone: true }).notNull().defaultNow();
/** URL https común, sin espacios ni comillas (mismo patrón que validaciones.sql). */
const urlHttps = (col: string, max: number) =>
  sql.raw(`${col} is null or (char_length(${col}) <= ${max} and ${col} ~ '^https://[^[:space:]"''<>]+$')`);

// ---------- Cuentas ----------

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  /** siempre en minúsculas */
  email: text().notNull().unique(),
  /** bcrypt; null si la cuenta solo entra con Google */
  passwordHash: text('password_hash'),
  firstName: text('first_name'),
  lastName: text('last_name'),
  /** token npsso de PSN para importar trofeos */
  psnNpsso: text('psn_npsso'),
  googleSub: text('google_sub').unique(),
  emailConfirmedAt: timestamp('email_confirmed_at', { withTimezone: true }),
  createdAt: ahora(),
  updatedAt: ahora(),
}, (t) => [
  check('users_email_formato', sql`${t.email} = lower(${t.email}) and char_length(${t.email}) between 3 and 254`),
  check('users_nombre_largo', sql`(${t.firstName} is null or char_length(${t.firstName}) <= 60) and (${t.lastName} is null or char_length(${t.lastName}) <= 60)`),
  check('users_npsso_formato', sql`${t.psnNpsso} is null or ${t.psnNpsso} ~ '^[A-Za-z0-9]{64}$'`),
]);

/** Links de un solo uso: confirmar el email, recuperar la contraseña y el canje del login con Google. */
export const authTokens = pgTable('auth_tokens', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: authTokenKindEnum().notNull(),
  /** sha256 del token: el token en sí solo viaja en el link */
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: ahora(),
}, (t) => [index('auth_tokens_user_idx').on(t.userId)]);

/** Sesiones: un refresh token por dispositivo, rotado en cada renovación. */
export const refreshTokens = pgTable('refresh_tokens', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: ahora(),
}, (t) => [index('refresh_tokens_user_idx').on(t.userId)]);

// ---------- Catálogo maestro ----------

export const games = pgTable('games', {
  id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  title: text().notNull(),
  normKey: text('norm_key').notNull().unique(),
});

export const editions = pgTable('editions', {
  id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  gameId: bigint('game_id', { mode: 'number' }).notNull().references(() => games.id, { onDelete: 'cascade' }),
  serialCode: text('serial_code').notNull().unique(),
  fullTitle: text('full_title'),
  region: regionEnum().notNull(),
  releaseYear: smallint('release_year'),
  coverUrl: text('cover_url'),
  barcodeEan: text('barcode_ean'),
}, (t) => [
  index('editions_game_id_idx').on(t.gameId),
  index('editions_barcode_idx').on(t.barcodeEan).where(sql`${t.barcodeEan} is not null`),
  check('editions_release_year_check', sql`${t.releaseYear} between 2006 and 2030`),
]);

export const editionPrices = pgTable('edition_prices', {
  editionId: bigint('edition_id', { mode: 'number' }).notNull().references(() => editions.id, { onDelete: 'cascade' }),
  source: text().notNull().default('pricecharting'),
  loosePrice: numeric('loose_price', { precision: 10, scale: 2, mode: 'number' }),
  cibPrice: numeric('cib_price', { precision: 10, scale: 2, mode: 'number' }),
  newPrice: numeric('new_price', { precision: 10, scale: 2, mode: 'number' }),
  currency: char({ length: 3 }).notNull().default('USD'),
  fetchedAt: ahora(),
}, (t) => [primaryKey({ columns: [t.editionId, t.fetchedAt] })]);

// ---------- Datos por usuario ----------

const duenio = () => uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' });

export const collectionItems = pgTable('collection_items', {
  userId: duenio(),
  editionId: bigint('edition_id', { mode: 'number' }).notNull().references(() => editions.id),
  condition: conditionEnum().notNull().default('completo'),
  pricePaid: numeric('price_paid', { precision: 10, scale: 2, mode: 'number' }),
  acquiredOn: date('acquired_on'),
  notes: text(),
  createdAt: ahora(),
}, (t) => [
  primaryKey({ columns: [t.userId, t.editionId] }),
  index('collection_items_edition_idx').on(t.editionId),
]);

export const wishlistItems = pgTable('wishlist_items', {
  userId: duenio(),
  gameId: bigint('game_id', { mode: 'number' }).notNull().references(() => games.id),
  preferredRegion: regionEnum('preferred_region'),
  maxPrice: numeric('max_price', { precision: 10, scale: 2, mode: 'number' }),
  priority: smallint().notNull().default(3),
  createdAt: ahora(),
  /** edición exacta buscada (vacía = cualquiera); la API verifica que sea de ese juego */
  editionId: bigint('edition_id', { mode: 'number' }).references(() => editions.id, { onDelete: 'set null' }),
}, (t) => [
  primaryKey({ columns: [t.userId, t.gameId] }),
  check('wishlist_items_priority_check', sql`${t.priority} between 1 and 5`),
  check('wishlist_max_price_rango', sql`${t.maxPrice} is null or (${t.maxPrice} > 0 and ${t.maxPrice} <= 99999)`),
]);

export const barcodeLinks = pgTable('barcode_links', {
  userId: duenio(),
  ean: text().notNull(),
  editionId: bigint('edition_id', { mode: 'number' }).notNull().references(() => editions.id, { onDelete: 'cascade' }),
  createdAt: ahora(),
  coverUrl: text('cover_url'),
  variante: text(),
}, (t) => [
  primaryKey({ columns: [t.userId, t.ean] }),
  index('barcode_links_edition_idx').on(t.editionId),
  check('barcode_ean_digitos', sql`${t.ean} ~ '^[0-9]{8,14}$'`),
  check('barcode_cover_url_https', urlHttps('cover_url', 500)),
  check('barcode_variante_conocida', sql`${t.variante} is null or ${t.variante} in ('Platinum', 'Greatest Hits', 'Essentials', 'The Best')`),
]);

export const checklistItems = pgTable('checklist_items', {
  userId: duenio(),
  id: uuid().notNull(),
  /** norm_key del juego, sin FK a propósito: sobrevive a los re-seeds del catálogo */
  gameKey: text('game_key').notNull(),
  kind: text().notNull(),
  title: text().notNull(),
  category: text(),
  done: boolean().notNull().default(false),
  position: integer().notNull().default(0),
  updatedAt: ahora(),
  detail: text(),
  iconUrl: text('icon_url'),
  hidden: boolean().notNull().default(false),
}, (t) => [
  primaryKey({ columns: [t.userId, t.id] }),
  index('checklist_items_game_idx').on(t.userId, t.gameKey),
  check('checklist_items_kind_check', sql`${t.kind} in ('trophy', 'progress')`),
  check('checklist_items_title_check', sql`char_length(${t.title}) between 1 and 300`),
  check('checklist_game_key_largo', sql`char_length(${t.gameKey}) between 1 and 200`),
  check('checklist_category_largo', sql`${t.category} is null or char_length(${t.category}) <= 30`),
  check('checklist_detail_largo', sql`${t.detail} is null or char_length(${t.detail}) <= 1000`),
  check('checklist_icon_url_https', urlHttps('icon_url', 1000)),
]);

export const psnProgress = pgTable('psn_progress', {
  userId: duenio(),
  gameKey: text('game_key').notNull(),
  progress: smallint().notNull().default(0),
  earned: smallint(),
  total: smallint(),
  psnTitle: text('psn_title'),
  updatedAt: ahora(),
  lastTrophyAt: timestamp('last_trophy_at', { withTimezone: true }),
}, (t) => [
  primaryKey({ columns: [t.userId, t.gameKey] }),
  check('psn_progress_progress_check', sql`${t.progress} between 0 and 100`),
  check('psn_game_key_largo', sql`char_length(${t.gameKey}) between 1 and 200`),
  check('psn_title_largo', sql`${t.psnTitle} is null or char_length(${t.psnTitle}) <= 300`),
  check('psn_trofeos_rango', sql`(${t.earned} is null or ${t.earned} >= 0) and (${t.total} is null or ${t.total} >= 0) and (${t.earned} is null or ${t.total} is null or ${t.earned} <= ${t.total})`),
]);

/** Horas jugadas (carga manual). La app todavía no la usa; se conserva con los datos. */
export const gamePlaytime = pgTable('game_playtime', {
  userId: duenio(),
  gameKey: text('game_key').notNull(),
  minutes: integer().notNull().default(0),
  updatedAt: ahora(),
}, (t) => [
  primaryKey({ columns: [t.userId, t.gameKey] }),
  check('game_playtime_minutes_check', sql`${t.minutes} >= 0 and ${t.minutes} <= 5256000`),
]);

export const schema = {
  users, authTokens, refreshTokens, games, editions, editionPrices,
  collectionItems, wishlistItems, barcodeLinks, checklistItems, psnProgress, gamePlaytime,
};
