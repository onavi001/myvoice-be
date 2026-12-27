import mongoose from 'mongoose';
import AiCallStat, { type AiCallStatScope, type IAiCallStat } from '../models/AiCallStat';

const DAY_MS = 24 * 60 * 60 * 1000;

/** El aviso automático salta si hoy hay al menos tantas peticiones sin respuesta... */
export const AI_ALERT_MIN_UNANSWERED = 5;
/** ...y son al menos esta parte de las de hoy. */
export const AI_ALERT_UNANSWERED_RATIO = 0.2;

export type AiCallOutcome = 'ok' | 'rateLimited' | 'notFound' | 'failed';
export type AiRequestKind = 'text' | 'vision';

function utcDay(now = Date.now()): Date {
  const date = new Date(now);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function headerNumber(headers: Headers | undefined, name: string): number | undefined {
  const raw = headers?.get(name);
  if (raw === null || raw === undefined || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined;
}

async function bump(scope: AiCallStatScope, name: string, outcome: AiCallOutcome, extra: Partial<IAiCallStat> = {}) {
  // Sin conexión lista no se espera a Mongo: contar nunca debe frenar ni romper una respuesta de la IA.
  if (mongoose.connection.readyState !== 1) return;
  try {
    await AiCallStat.updateOne(
      { day: utcDay(), scope, name },
      { $inc: { calls: 1, [outcome]: 1 }, ...(Object.keys(extra).length ? { $set: extra } : {}) },
      { upsert: true }
    );
  } catch (error) {
    console.error('[ai-stats] No se pudo guardar el contador:', error);
  }
}

/** Una llamada a un modelo de Groq. Las cabeceras traen el cupo diario del modelo y lo que queda. */
export function recordModelCall(model: string, outcome: AiCallOutcome, headers?: Headers): Promise<void> {
  const limitRequests = headerNumber(headers, 'x-ratelimit-limit-requests');
  const remainingRequests = headerNumber(headers, 'x-ratelimit-remaining-requests');
  const quota =
    limitRequests !== undefined && remainingRequests !== undefined
      ? { limitRequests, remainingRequests, remainingAt: new Date() }
      : {};
  return bump('model', model.slice(0, 120), outcome, quota);
}

/** Una petición de la app: con respuesta de algún modelo, o sin ninguna (se usó el respaldo). */
export function recordAiRequest(kind: AiRequestKind, answered: boolean): Promise<void> {
  return bump('request', kind, answered ? 'ok' : 'failed');
}

export type AiRequestCounts = { calls: number; ok: number; failed: number };
export type AiModelUsage = Pick<
  IAiCallStat,
  'calls' | 'ok' | 'rateLimited' | 'notFound' | 'failed' | 'limitRequests' | 'remainingRequests' | 'remainingAt'
> & { model: string };
export type AiUsageDay = {
  /** YYYY-MM-DD (UTC). */
  date: string;
  requests: Record<AiRequestKind, AiRequestCounts>;
  models: AiModelUsage[];
};
export type AiUsageReport = { days: AiUsageDay[]; alert: { minUnanswered: number; unansweredRatio: number } };

const emptyRequests = (): Record<AiRequestKind, AiRequestCounts> => ({
  text: { calls: 0, ok: 0, failed: 0 },
  vision: { calls: 0, ok: 0, failed: 0 },
});

/** Para el admin: los últimos `days` días con uso, del más reciente al más viejo. */
export async function getAiUsageReport(days = 14, now = Date.now()): Promise<AiUsageReport> {
  const since = utcDay(now - (days - 1) * DAY_MS);
  const docs = await AiCallStat.find({ day: { $gte: since } }, { _id: 0, __v: 0 })
    .sort({ day: -1, scope: 1, name: 1 })
    .lean();
  const byDate = new Map<string, AiUsageDay>();
  for (const doc of docs) {
    const date = doc.day.toISOString().slice(0, 10);
    let entry = byDate.get(date);
    if (!entry) {
      entry = { date, requests: emptyRequests(), models: [] };
      byDate.set(date, entry);
    }
    if (doc.scope === 'request') {
      if (doc.name === 'text' || doc.name === 'vision') {
        entry.requests[doc.name] = { calls: doc.calls ?? 0, ok: doc.ok ?? 0, failed: doc.failed ?? 0 };
      }
      continue;
    }
    entry.models.push({
      model: doc.name,
      calls: doc.calls ?? 0,
      ok: doc.ok ?? 0,
      rateLimited: doc.rateLimited ?? 0,
      notFound: doc.notFound ?? 0,
      failed: doc.failed ?? 0,
      ...(doc.limitRequests !== undefined ? { limitRequests: doc.limitRequests } : {}),
      ...(doc.remainingRequests !== undefined ? { remainingRequests: doc.remainingRequests } : {}),
      ...(doc.remainingAt ? { remainingAt: doc.remainingAt } : {}),
    });
  }
  for (const entry of byDate.values()) entry.models.sort((a, b) => b.calls - a.calls);
  return {
    days: [...byDate.values()],
    alert: { minUnanswered: AI_ALERT_MIN_UNANSWERED, unansweredRatio: AI_ALERT_UNANSWERED_RATIO },
  };
}

export type AiHealth = { ok: boolean; requests: number; unanswered: number };

/** Solo conteos de hoy (UTC): el endpoint es público y el detalle se ve en Admin. */
export async function getAiHealth(now = Date.now()): Promise<AiHealth> {
  const docs = await AiCallStat.find({ day: utcDay(now), scope: 'request' }, { calls: 1, failed: 1 }).lean();
  const requests = docs.reduce((sum, doc) => sum + (doc.calls ?? 0), 0);
  const unanswered = docs.reduce((sum, doc) => sum + (doc.failed ?? 0), 0);
  const alarming = unanswered >= AI_ALERT_MIN_UNANSWERED && unanswered >= requests * AI_ALERT_UNANSWERED_RATIO;
  return { ok: !alarming, requests, unanswered };
}

/** El aviso preventivo salta al gastar esta parte del cupo diario de todos los modelos. */
export const AI_QUOTA_ALERT_RATIO = 0.7;

export type AiQuotaHealth = { ok: boolean; usedPercent: number | null };

/**
 * Parte gastada hoy (UTC) del cupo diario de los modelos configurados, según lo último que dijo Groq de cada uno.
 * Un modelo sin datos hoy no se usó: cuenta con su cupo completo (el mayor que Groq informó hoy, porque todos los
 * modelos de un mismo plan tienen el mismo). Sin ningún dato de cupo hoy, `usedPercent` es null.
 */
export async function getAiQuotaHealth(models: string[], now = Date.now()): Promise<AiQuotaHealth> {
  const configured = [...new Set(models)];
  const docs = await AiCallStat.find(
    { day: utcDay(now), scope: 'model', name: { $in: configured } },
    { name: 1, limitRequests: 1, remainingRequests: 1 }
  ).lean();
  const known = new Map<string, { limit: number; remaining: number }>();
  for (const doc of docs) {
    if (doc.limitRequests === undefined || doc.remainingRequests === undefined || doc.limitRequests <= 0) continue;
    known.set(doc.name, { limit: doc.limitRequests, remaining: Math.min(doc.remainingRequests, doc.limitRequests) });
  }
  if (known.size === 0) return { ok: true, usedPercent: null };
  const fullLimit = Math.max(...[...known.values()].map((quota) => quota.limit));
  let limit = 0;
  let remaining = 0;
  for (const model of configured) {
    const quota = known.get(model) ?? { limit: fullLimit, remaining: fullLimit };
    limit += quota.limit;
    remaining += quota.remaining;
  }
  const used = (limit - remaining) / limit;
  return { ok: used < AI_QUOTA_ALERT_RATIO, usedPercent: Math.round(used * 100) };
}
