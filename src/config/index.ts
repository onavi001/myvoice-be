import dotenv from 'dotenv';
dotenv.config();

export const MONGO_URI = process.env.MONGO_URI || '';
export const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;
export const JWT_SECRET = process.env.JWT_SECRET || '';
export const APP_URL = process.env.APP_URL || 'http://localhost:3000';
export const EMAIL_USER = process.env.EMAIL_USER || '';
export const EMAIL_PASS = process.env.EMAIL_PASS || '';
export const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
/** Debe ser menor que maxDuration de Vercel (p. ej. 60s). */
export const GROQ_VISION_TIMEOUT_MS = process.env.GROQ_VISION_TIMEOUT_MS
  ? Number(process.env.GROQ_VISION_TIMEOUT_MS)
  : 55_000;
export const GROQ_TEXT_TIMEOUT_MS = process.env.GROQ_TEXT_TIMEOUT_MS
  ? Number(process.env.GROQ_TEXT_TIMEOUT_MS)
  : 25_000;
/**
 * Tiempo total para importar una rutina con IA. Debe caber en el maxDuration de src/index.ts (60 s, máximo del plan
 * Hobby) con margen para guardar, y quedar por debajo de los 90 s que espera la app (AI_REQUEST_TIMEOUT_MS).
 */
export const ROUTINE_IMPORT_BUDGET_MS = process.env.ROUTINE_IMPORT_BUDGET_MS
  ? Number(process.env.ROUTINE_IMPORT_BUDGET_MS)
  : 55_000;
export const API_RATE_LIMIT_WINDOW_MS = process.env.API_RATE_LIMIT_WINDOW_MS
  ? Number(process.env.API_RATE_LIMIT_WINDOW_MS)
  : 15 * 60 * 1000;
export const API_RATE_LIMIT_MAX = process.env.API_RATE_LIMIT_MAX ? Number(process.env.API_RATE_LIMIT_MAX) : 500;
/** Vida del JWT de sesión (formato de jsonwebtoken, p. ej. '30d'). */
export const SESSION_TOKEN_TTL = process.env.SESSION_TOKEN_TTL || '30d';
/** Si al token le queda menos que esto, /api/auth/verify devuelve uno nuevo. */
export const SESSION_RENEW_THRESHOLD_SECONDS = process.env.SESSION_RENEW_THRESHOLD_SECONDS
  ? Number(process.env.SESSION_RENEW_THRESHOLD_SECONDS)
  : 7 * 24 * 60 * 60;
export const AUTH_RATE_LIMIT_MAX = process.env.AUTH_RATE_LIMIT_MAX ? Number(process.env.AUTH_RATE_LIMIT_MAX) : 40;
/** Registros por IP y hora (cuentas nuevas, válidas o no). */
export const SIGNUP_RATE_LIMIT_MAX = process.env.SIGNUP_RATE_LIMIT_MAX ? Number(process.env.SIGNUP_RATE_LIMIT_MAX) : 20;

/** Rutinas con IA sin cuenta ("probar antes de registrarse") por conexión y día UTC. */
export const TRIAL_PER_IP_PER_DAY = process.env.TRIAL_PER_IP_PER_DAY ? Number(process.env.TRIAL_PER_IP_PER_DAY) : 3;
/** Tope diario de rutinas sin cuenta entre todas las conexiones: acota el gasto de IA. */
export const TRIAL_GLOBAL_PER_DAY = process.env.TRIAL_GLOBAL_PER_DAY ? Number(process.env.TRIAL_GLOBAL_PER_DAY) : 200;

/**
 * Client IDs de OAuth de Google (web y Android) separados por comas. Vacío: entrar con Google desactivado.
 */
export const GOOGLE_CLIENT_IDS = (process.env.GOOGLE_CLIENT_IDS ?? '')
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is required');
}
