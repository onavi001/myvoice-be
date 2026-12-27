import { Request, Response, Router } from 'express';
import { checkHealth } from '../services/healthService';
import { sendSuccess } from '../utils/apiResponse';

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

export default router;
