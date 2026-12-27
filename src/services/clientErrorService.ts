import { createHash } from 'crypto';
import { z } from 'zod';
import ClientError, {
  CLIENT_ERROR_MAX_GROUPS,
  CLIENT_ERROR_PLATFORMS,
  CLIENT_ERROR_SOURCES,
  type IClientError,
} from '../models/ClientError';
import { isDuplicateKeyError } from '../models/pendingRequestIndexes';

const MESSAGE_MAX = 300;
const STACK_MAX = 1500;
const STACK_LINES = 8;
/** Un error aparecido en las últimas 24 h que ya pasó estas veces dispara el aviso automático. */
export const CLIENT_ERROR_ALERT_COUNT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

// Exigir strings impide que un objeto como { "$ne": null } llegue a un filtro de Mongo.
const reportSchema = z.object({
  message: z.string().trim().min(1).max(5000),
  stack: z.string().max(20000).optional(),
  source: z.enum(CLIENT_ERROR_SOURCES),
  page: z.string().max(2000).optional(),
  platform: z.enum(CLIENT_ERROR_PLATFORMS),
  appVersion: z.string().trim().max(40).optional(),
});

export type ClientErrorReport = z.infer<typeof reportSchema>;

/** Quita lo que podría identificar a alguien: correos, tokens (JWT y similares), URLs y números largos. */
export function scrubText(text: string): string {
  return text
    .replace(/[^\s@'"()<>]+@[^\s@'"()<>]+\.[a-z]{2,}/gi, '[correo]')
    .replace(/\beyJ[\w-]*\.[\w-]+\.[\w-]+/g, '[token]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
    .replace(/https?:\/\/[^\s'")]+/g, (url) => {
      try {
        return new URL(url).pathname.split('/').pop() || '[url]';
      } catch {
        return '[url]';
      }
    })
    .replace(/\d{6,}/g, '[n]');
}

/** Ruta sin parámetros; los segmentos que parecen ids o tokens pasan a :id para agrupar. */
function normalizePage(raw: string | undefined): string {
  if (!raw) return '/';
  const pathname = raw.split(/[?#]/)[0] || '/';
  const segments = pathname
    .split('/')
    .map((segment) =>
      /^[0-9a-f]{16,}$/i.test(segment) || /^\d{4,}$/.test(segment) || segment.length > 30 ? ':id' : segment
    );
  return segments.join('/').slice(0, 200) || '/';
}

/**
 * Deja cada línea del stack como `at función (assets/index.js:12:345)`: sin dominio, parámetros ni el hash que
 * Vite pone en los nombres (cambia en cada versión y separaría el mismo error en grupos distintos).
 */
function normalizeStack(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at ') || /@.+:\d+:\d+$/.test(line))
    .slice(0, STACK_LINES)
    .map((line) =>
      scrubText(
        line.replace(/(?:https?|capacitor|file):\/\/[^/\s)]*\/([^\s)?#]*)(?:[?#][^\s):]*)?(:\d+:\d+)?/g, '$1$2')
      ).replace(/-[A-Za-z0-9_]{8}\.js/g, '.js')
    )
    .join('\n')
    .slice(0, STACK_MAX);
}

/** Los números (líneas, ids) no separan grupos: «reading 'x' at 12» y «at 13» son la misma falla. */
function fingerprint(source: string, platform: string, message: string, stack: string): string {
  const firstFrame = (stack.split('\n')[0] ?? '').replace(/:\d+:\d+/g, '');
  const base = [source, platform, message.replace(/\d+/g, '0'), firstFrame].join('|');
  return createHash('sha1').update(base).digest('hex');
}

export function parseClientErrorReport(body: unknown): Omit<IClientError, 'count' | 'firstSeen' | 'lastSeen'> | null {
  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) return null;
  const { source, platform } = parsed.data;
  const message = scrubText(parsed.data.message).slice(0, MESSAGE_MAX);
  const stack = normalizeStack(parsed.data.stack);
  return {
    key: fingerprint(source, platform, message, stack),
    message,
    source,
    stack: stack || undefined,
    page: normalizePage(parsed.data.page),
    platform,
    appVersion: parsed.data.appVersion ? parsed.data.appVersion.replace(/[^\w.+-]/g, '') || undefined : undefined,
  };
}

/** Guarda el informe. Nunca falla hacia fuera: un informe perdido no importa. */
export async function recordClientError(body: unknown): Promise<void> {
  const error = parseClientErrorReport(body);
  if (!error) return;
  const now = new Date();
  const latest = { lastSeen: now, page: error.page, ...(error.appVersion ? { appVersion: error.appVersion } : {}) };
  try {
    const bumped = await ClientError.updateOne({ key: error.key }, { $inc: { count: 1 }, $set: latest });
    if (bumped.matchedCount > 0) return;
    if ((await ClientError.countDocuments()) >= CLIENT_ERROR_MAX_GROUPS) return;
    try {
      await ClientError.create({ ...error, count: 1, firstSeen: now, lastSeen: now });
    } catch (createError) {
      // Otro informe igual lo creó a la vez.
      if (!isDuplicateKeyError(createError)) throw createError;
      await ClientError.updateOne({ key: error.key }, { $inc: { count: 1 }, $set: latest });
    }
  } catch (dbError) {
    console.error('[client-error] No se pudo guardar el informe:', dbError);
  }
}

export type ClientErrorView = Omit<IClientError, 'key'> & { _id: string };

/** Para el admin: los grupos más recientes primero. */
export async function listClientErrors(limit = 100): Promise<ClientErrorView[]> {
  const docs = await ClientError.find({}, { key: 0, __v: 0 }).sort({ lastSeen: -1 }).limit(limit).lean();
  return docs.map((doc) => ({ ...doc, _id: String(doc._id) }));
}

/** Marcar como resuelto: si vuelve a pasar, aparece como error nuevo. */
export async function deleteClientError(id: string): Promise<boolean> {
  const result = await ClientError.deleteOne({ _id: id });
  return result.deletedCount > 0;
}

export type ClientErrorHealth = {
  ok: boolean;
  /** Errores aparecidos en las últimas 24 h que ya pasaron CLIENT_ERROR_ALERT_COUNT veces. */
  newRepeating: number;
  /** Grupos con algún error en las últimas 24 h. */
  active24h: number;
  /** Veces que pasaron, en total, los grupos activos (incluye las anteriores a las 24 h). */
  occurrences24h: number;
};

/** Solo conteos: el endpoint es público y los mensajes se ven en Admin. */
export async function getClientErrorHealth(now = Date.now()): Promise<ClientErrorHealth> {
  const since = new Date(now - DAY_MS);
  const [newRepeating, active] = await Promise.all([
    ClientError.countDocuments({ firstSeen: { $gte: since }, count: { $gte: CLIENT_ERROR_ALERT_COUNT } }),
    ClientError.aggregate<{ groups: number; occurrences: number }>([
      { $match: { lastSeen: { $gte: since } } },
      { $group: { _id: null, groups: { $sum: 1 }, occurrences: { $sum: '$count' } } },
    ]),
  ]);
  return {
    ok: newRepeating === 0,
    newRepeating,
    active24h: active[0]?.groups ?? 0,
    occurrences24h: active[0]?.occurrences ?? 0,
  };
}
