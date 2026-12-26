import { Router } from 'express';
import { generateTrialRoutine } from '../controllers/trialController';

const router = Router();

/**
 * @openapi
 * /api/trial/routine:
 *   post:
 *     tags: [Routines]
 *     summary: Generar una rutina con IA sin cuenta (no se guarda)
 *     description: >
 *       Para que una persona nueva vea su rutina antes de registrarse. Mismo cuerpo que /api/routines/generate.
 *       Un principiante sin notas recibe el plan de inicio (sin IA, `starterPlan: true`) y no gasta pruebas.
 *       Límite diario por conexión (TRIAL_PER_IP_PER_DAY, 3) y global (TRIAL_GLOBAL_PER_DAY, 200); las
 *       generaciones fallidas no cuentan. La IP solo se guarda como HMAC.
 *     responses:
 *       200:
 *         description: Borrador de rutina sin userId
 *       400:
 *         description: Datos inválidos (no llama a la IA)
 *       429:
 *         description: Límite por conexión (TRIAL_LIMIT_EXCEEDED) o global (TRIAL_UNAVAILABLE) alcanzado
 */
router.post('/routine', generateTrialRoutine);

export default router;
