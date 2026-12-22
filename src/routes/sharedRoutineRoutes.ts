import { Router } from 'express';
import { getSharedRoutineByCode } from '../controllers/shareController';

const router = Router();

/**
 * @openapi
 * /api/shared-routines/{code}:
 *   get:
 *     tags: [Routines]
 *     summary: Ver una rutina compartida por enlace (sin sesión)
 *     description: Solo el plan (días, ejercicios, series, repeticiones, descanso y consejos). Sin pesos, notas, progreso ni dueño.
 *     parameters:
 *       - in: path
 *         name: code
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: La rutina compartida
 *       404:
 *         description: Código inexistente, mal formado o la rutina dejó de compartirse
 */
router.get('/:code', getSharedRoutineByCode);

export default router;
