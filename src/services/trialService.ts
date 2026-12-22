import { createHmac } from 'crypto';
import { JWT_SECRET, TRIAL_GLOBAL_PER_DAY, TRIAL_PER_IP_PER_DAY } from '../config';
import TrialUsage from '../models/TrialUsage';

const GLOBAL_KEY = 'global';

export function trialDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** La IP se guarda como HMAC: sirve para contar sin poder recuperarla. */
export function trialKeyForIp(ip: string): string {
  return createHmac('sha256', JWT_SECRET).update(`trial:${ip}`).digest('hex').slice(0, 32);
}

const isDuplicateKeyError = (error: unknown) => (error as { code?: number })?.code === 11000;

/** Suma uno solo si sigue por debajo del límite (mismo patrón atómico que la cuota de IA). */
async function reserve(key: string, day: string, limit: number): Promise<boolean> {
  const filter = { key, day, count: { $not: { $gte: limit } } };
  const update = { $inc: { count: 1 } };
  try {
    await TrialUsage.findOneAndUpdate(filter, update, { upsert: true, new: true }).lean();
    return true;
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    return (await TrialUsage.findOneAndUpdate(filter, update, { new: true }).lean()) !== null;
  }
}

async function release(key: string, day: string): Promise<void> {
  await TrialUsage.updateOne({ key, day, count: { $gt: 0 } }, { $inc: { count: -1 } });
}

export type TrialReservation = { ok: true; release: () => Promise<void> } | { ok: false; reason: 'ip' | 'global' };

/** Reserva una prueba para la conexión. Si luego falla la generación, llamar a `release`. */
export async function reserveTrial(ip: string, now = new Date()): Promise<TrialReservation> {
  const day = trialDay(now);
  const ipKey = trialKeyForIp(ip);
  if (!(await reserve(ipKey, day, TRIAL_PER_IP_PER_DAY))) return { ok: false, reason: 'ip' };
  if (!(await reserve(GLOBAL_KEY, day, TRIAL_GLOBAL_PER_DAY))) {
    await release(ipKey, day);
    return { ok: false, reason: 'global' };
  }
  return {
    ok: true,
    release: async () => {
      await Promise.all([release(ipKey, day), release(GLOBAL_KEY, day)]);
    },
  };
}
