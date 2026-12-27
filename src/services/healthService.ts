import mongoose from 'mongoose';
import { GROQ_API_KEY } from '../config';
import { connectDB } from '../utils/mongodb';
import { runDbAudit, type DbAuditIssue } from './dbAuditService';
import { GROQ_CHAT_MODELS, GROQ_TEXT_MODELS, GROQ_VISION_MODELS } from './groqService';
import { getClientErrorHealth, type ClientErrorHealth } from './clientErrorService';
import { getAiHealth, getAiQuotaHealth, type AiHealth, type AiQuotaHealth } from './aiCallStatsService';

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

const AUDIT_CACHE_MS = 6 * 60 * 60 * 1000;

export type PublicDbAudit = {
  ok: boolean;
  checkedAt: string;
  issueCount: number;
  /** Sin detalles ni conteos: es un endpoint público. El informe completo va a los logs de Vercel. */
  issues: Array<Pick<DbAuditIssue, 'type' | 'collection'>>;
};

let auditCache: { at: number; value: PublicDbAudit } | null = null;

/** Solo para tests. */
export function resetHealthCache() {
  groqCache = null;
  auditCache = null;
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** La conexión lista, o null. En un arranque en frío la abre (o espera la que ya se está abriendo). */
async function connectedDb() {
  // En un arranque en frío de Vercel la conexión puede no haber empezado todavía (readyState 0) o estar a medias.
  // connectDB comparte el intento en curso, o lo repite si el anterior falló.
  if (mongoose.connection.readyState !== 1) await withTimeout(connectDB());
  const db = mongoose.connection.db;
  return mongoose.connection.readyState === 1 && db ? db : null;
}

async function checkDb(): Promise<boolean> {
  try {
    const db = await connectedDb();
    if (!db) return false;
    await withTimeout(db.admin().ping());
    return true;
  } catch {
    return false;
  }
}

/** Errores nuevos de la app que se repiten, o null si la base no está conectada. */
export async function checkClientErrors(): Promise<ClientErrorHealth | null> {
  let db;
  try {
    db = await connectedDb();
  } catch {
    return null;
  }
  if (!db) return null;
  return getClientErrorHealth();
}

/** Si hoy la IA responde (peticiones con y sin respuesta), o null si la base no está conectada. */
export async function checkAi(): Promise<AiHealth | null> {
  let db;
  try {
    db = await connectedDb();
  } catch {
    return null;
  }
  if (!db) return null;
  return getAiHealth();
}

/** Parte gastada hoy del cupo diario de los modelos configurados, o null si la base no está conectada. */
export async function checkAiQuota(): Promise<AiQuotaHealth | null> {
  let db;
  try {
    db = await connectedDb();
  } catch {
    return null;
  }
  if (!db) return null;
  return getAiQuotaHealth([...GROQ_TEXT_MODELS, ...GROQ_VISION_MODELS, ...GROQ_CHAT_MODELS]);
}

/** Auditoría de la estructura de la base, guardada 6 horas (el aviso automático la pide una vez al día). */
export async function checkDbAudit(): Promise<PublicDbAudit | null> {
  if (auditCache && Date.now() - auditCache.at < AUDIT_CACHE_MS) return auditCache.value;
  let db;
  try {
    db = await connectedDb();
  } catch {
    return null;
  }
  if (!db) return null;
  const report = await runDbAudit(db);
  if (!report.ok) console.error('[health] DB audit issues:', JSON.stringify(report.issues));
  const value: PublicDbAudit = {
    ok: report.ok,
    checkedAt: report.checkedAt,
    issueCount: report.issueCount,
    issues: report.issues.map(({ type, collection }) => ({ type, collection })),
  };
  auditCache = { at: Date.now(), value };
  return value;
}

/**
 * Pide la lista de modelos (no gasta cupo de peticiones). Así se detecta lo de diciembre de 2026, cuando Groq
 * retiró los modelos y toda la IA caía a los respaldos sin que nadie se enterara.
 */
async function fetchGroqHealth(): Promise<GroqHealth> {
  const configured = [...new Set([...GROQ_TEXT_MODELS, ...GROQ_VISION_MODELS, ...GROQ_CHAT_MODELS])];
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
