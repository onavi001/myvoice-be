import mongoose from 'mongoose';
import { GROQ_API_KEY } from '../config';
import { GROQ_TEXT_MODELS, GROQ_VISION_MODELS } from './groqService';

export type GroqHealth = {
  ok: boolean;
  /** Modelos configurados que Groq ofrece ahora. */
  text: number;
  vision: number;
  /** Modelos configurados que Groq ya no ofrece (o todos, si no respondió). */
  missing: string[];
};

export type Health = { ok: boolean; db: boolean; groq: GroqHealth };

const GROQ_CACHE_MS = 5 * 60 * 1000;
const CHECK_TIMEOUT_MS = 5000;

let groqCache: { at: number; value: GroqHealth } | null = null;

/** Solo para tests. */
export function resetHealthCache() {
  groqCache = null;
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const CONNECTING = 2;

async function checkDb(): Promise<boolean> {
  try {
    // En un arranque en frío de Vercel la conexión se abre al cargar el módulo y puede no haber terminado: se
    // espera, como hacen las demás rutas (Mongoose deja sus consultas en cola hasta que conecta).
    if (mongoose.connection.readyState === CONNECTING) await withTimeout(mongoose.connection.asPromise());
    const db = mongoose.connection.db;
    if (mongoose.connection.readyState !== 1 || !db) return false;
    await withTimeout(db.admin().ping());
    return true;
  } catch {
    return false;
  }
}

/**
 * Pide la lista de modelos (no gasta cupo de peticiones). Así se detecta lo de diciembre de 2026, cuando Groq
 * retiró los modelos y toda la IA caía a los respaldos sin que nadie se enterara.
 */
async function fetchGroqHealth(): Promise<GroqHealth> {
  const configured = [...new Set([...GROQ_TEXT_MODELS, ...GROQ_VISION_MODELS])];
  const down: GroqHealth = { ok: false, text: 0, vision: 0, missing: configured };
  if (!GROQ_API_KEY) return down;
  try {
    const response = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error(`[health] Groq models status ${response.status}`);
      return down;
    }
    const json = (await response.json()) as { data?: Array<{ id?: string }> };
    const available = new Set((json.data ?? []).map((m) => m.id));
    const text = GROQ_TEXT_MODELS.filter((m) => available.has(m)).length;
    const vision = GROQ_VISION_MODELS.filter((m) => available.has(m)).length;
    return { ok: text > 0 && vision > 0, text, vision, missing: configured.filter((m) => !available.has(m)) };
  } catch (error) {
    console.error('[health] Groq models error:', error);
    return down;
  }
}

async function checkGroq(): Promise<GroqHealth> {
  // Con caché: un endpoint público no debe poder usarse para llamar a Groq sin parar.
  if (groqCache && Date.now() - groqCache.at < GROQ_CACHE_MS) return groqCache.value;
  const value = await fetchGroqHealth();
  groqCache = { at: Date.now(), value };
  return value;
}

export async function checkHealth(): Promise<Health> {
  const [db, groq] = await Promise.all([checkDb(), checkGroq()]);
  return { ok: db && groq.ok, db, groq };
}
