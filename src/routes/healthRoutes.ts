import { Request, Response, Router } from 'express';
import { checkAi, checkAiQuota, checkClientErrors, checkDbAudit, checkHealth } from '../services/healthService';
import { sendError, sendSuccess } from '../utils/apiResponse';

export { resetHealthCache } from '../services/healthService';

const router = Router();

/**
 * @openapi
 * /api/health:
 *   get:
 *     tags: [App]
 *     summary: Salud del servicio (base de datos y modelos de Groq configurados)
 *     description: Lo usa el aviso automático de GitHub Actions. La consulta a Groq se guarda 5 minutos y solo pide la lista de modelos (no gasta cupo).
 *     responses:
 *       200:
 *         description: "Todo bien: { ok, db, groq: { ok, text, vision, missing } }"
 *       503:
 *         description: Algo falla; el cuerpo dice qué
 */
router.get('/', async (_req: Request, res: Response) => {
  const health = await checkHealth();
  return sendSuccess(res, health.ok ? 200 : 503, health.ok ? 'OK' : 'Servicio degradado', health);
});

/**
 * @openapi
 * /api/health/db-audit:
 *   get:
 *     tags: [App]
 *     summary: Auditoría de la estructura de la base (solo lectura, guardada 6 horas)
 *     description: Colecciones con validador, índices esperados y datos con formato viejo. Solo devuelve tipos de problema y colección; el detalle va a los logs.
 *     responses:
 *       200:
 *         description: Sin problemas
 *       503:
 *         description: Hay problemas (o la base no está conectada)
 */
router.get('/db-audit', async (_req: Request, res: Response) => {
  try {
    const audit = await checkDbAudit();
    if (!audit) return sendError(res, 503, 'Base de datos no conectada');
    return sendSuccess(res, audit.ok ? 200 : 503, audit.ok ? 'OK' : 'Problemas en la base de datos', audit);
  } catch (error) {
    console.error('[health] DB audit error:', error);
    return sendError(res, 503, 'No se pudo auditar la base de datos');
  }
});

/**
 * @openapi
 * /api/health/client-errors:
 *   get:
 *     tags: [App]
 *     summary: Errores nuevos de la app que se repiten
 *     description: 503 si un error aparecido en las últimas 24 h ya pasó 5 veces. Solo conteos; los mensajes se ven en Admin.
 *     responses:
 *       200:
 *         description: "Sin errores nuevos repetidos: { ok, newRepeating, active24h, occurrences24h }"
 *       503:
 *         description: Hay errores nuevos que se repiten (o la base no está conectada)
 */
router.get('/client-errors', async (_req: Request, res: Response) => {
  try {
    const health = await checkClientErrors();
    if (!health) return sendError(res, 503, 'Base de datos no conectada');
    return sendSuccess(res, health.ok ? 200 : 503, health.ok ? 'OK' : 'Errores nuevos en la app', health);
  } catch (error) {
    console.error('[health] Client errors check error:', error);
    return sendError(res, 503, 'No se pudieron revisar los errores de la app');
  }
});

/**
 * @openapi
 * /api/health/ai:
 *   get:
 *     tags: [App]
 *     summary: Si hoy (UTC) la IA responde
 *     description: 503 si hoy hay al menos 5 peticiones de IA sin respuesta de ningún modelo y son al menos el 20 %. Solo conteos; el detalle por modelo y el cupo se ven en Admin.
 *     responses:
 *       200:
 *         description: "La IA responde: { ok, requests, unanswered }"
 *       503:
 *         description: Muchas peticiones sin respuesta (o la base no está conectada)
 */
router.get('/ai', async (_req: Request, res: Response) => {
  try {
    const health = await checkAi();
    if (!health) return sendError(res, 503, 'Base de datos no conectada');
    return sendSuccess(res, health.ok ? 200 : 503, health.ok ? 'OK' : 'La IA no responde', health);
  } catch (error) {
    console.error('[health] AI check error:', error);
    return sendError(res, 503, 'No se pudo revisar la IA');
  }
});

/**
 * @openapi
 * /api/health/ai-quota:
 *   get:
 *     tags: [App]
 *     summary: Parte gastada hoy (UTC) del cupo diario de Groq
 *     description: Aviso preventivo. 503 al gastar el 70 % del cupo de todos los modelos configurados, según lo último que Groq informó de cada uno; un modelo sin uso hoy cuenta con su cupo completo. Solo el porcentaje.
 *     responses:
 *       200:
 *         description: "Por debajo del 70 %: { ok, usedPercent } (null sin datos de hoy)"
 *       503:
 *         description: Cupo casi agotado (o la base no está conectada)
 */
router.get('/ai-quota', async (_req: Request, res: Response) => {
  try {
    const quota = await checkAiQuota();
    if (!quota) return sendError(res, 503, 'Base de datos no conectada');
    return sendSuccess(res, quota.ok ? 200 : 503, quota.ok ? 'OK' : 'Cupo diario de IA casi agotado', quota);
  } catch (error) {
    console.error('[health] AI quota check error:', error);
    return sendError(res, 503, 'No se pudo revisar el cupo de IA');
  }
});

export default router;
