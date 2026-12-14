import AiUsage from '../models/AiUsage';
import User from '../models/Users';
import { AI_FEATURES, AI_MONTHLY_LIMITS, type AiFeature } from '../config/aiLimits';

export function currentUsageMonth(now = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

const isDuplicateKeyError = (error: unknown) => (error as { code?: number })?.code === 11000;

/** Los admins no tienen límite (para poder probar). */
export async function isAiQuotaExempt(userId: string): Promise<boolean> {
  const user = await User.findById(userId).select('role').lean();
  return user?.role === 'admin';
}

/**
 * Reserva una unidad de forma atómica: solo incrementa si el contador sigue por debajo del límite.
 * Si ya se llegó al límite, el filtro no coincide y el upsert choca con el índice único → bloqueado.
 */
export async function reserveAiQuota(
  userId: string,
  feature: AiFeature,
  month = currentUsageMonth()
): Promise<{ ok: true; used: number } | { ok: false; used: number }> {
  const limit = AI_MONTHLY_LIMITS[feature];
  const field = `counts.${feature}`;
  const filter = { userId, month, [field]: { $not: { $gte: limit } } };
  const update = { $inc: { [field]: 1 } };

  try {
    const doc = await AiUsage.findOneAndUpdate(filter, update, { upsert: true, new: true }).lean();
    return { ok: true, used: doc?.counts?.[feature] ?? 1 };
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    // Dos primeras peticiones simultáneas también pueden chocar: reintentar sin upsert.
    const doc = await AiUsage.findOneAndUpdate(filter, update, { new: true }).lean();
    if (doc) return { ok: true, used: doc.counts?.[feature] ?? 1 };
    return { ok: false, used: limit };
  }
}

/** Devuelve la unidad reservada cuando la generación falló. */
export async function refundAiQuota(userId: string, feature: AiFeature, month: string): Promise<void> {
  const field = `counts.${feature}`;
  await AiUsage.updateOne({ userId, month, [field]: { $gt: 0 } }, { $inc: { [field]: -1 } });
}

export async function getAiUsageSummary(userId: string) {
  const month = currentUsageMonth();
  const [doc, unlimited, aiRoutineMonth] = await Promise.all([
    AiUsage.findOne({ userId, month }).select('counts').lean(),
    isAiQuotaExempt(userId),
    // Cualquier mes con una rutina generada o importada (las fallidas se devuelven y no cuentan). Da la
    // medalla "Rutina con IA" a la cuenta y no al dispositivo.
    AiUsage.exists({ userId, $or: [{ 'counts.aiGenerate': { $gt: 0 } }, { 'counts.aiImport': { $gt: 0 } }] }),
  ]);
  const counts = Object.fromEntries(AI_FEATURES.map((f) => [f, doc?.counts?.[f] ?? 0])) as Record<AiFeature, number>;
  return { month, unlimited, limits: AI_MONTHLY_LIMITS, counts, hasCreatedAiRoutine: aiRoutineMonth !== null };
}
