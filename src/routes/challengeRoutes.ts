import { Router } from 'express';
import { getMyChallenge, leaveMyChallenge, startMyChallenge } from '../controllers/challengeController';
import { requireAuth } from '../middleware/auth';

const router = Router();

router.use(requireAuth);

/**
 * @openapi
 * /api/challenge:
 *   get:
 *     tags: [Profile]
 *     summary: Reto de 30 días del usuario
 *     description: Entrenar 12 días distintos en los 30 días desde que se apunta. El progreso lo calcula la app con el historial.
 *     responses:
 *       200:
 *         description: "{ challenge: { startedAt, days: 30, goal: 12 } } o { challenge: null }"
 *       401:
 *         description: No autenticado
 *   delete:
 *     tags: [Profile]
 *     summary: Dejar el reto
 *     responses:
 *       200:
 *         description: "{ challenge: null }"
 * /api/challenge/start:
 *   post:
 *     tags: [Profile]
 *     summary: Apuntarse al reto o volver a empezarlo (la fecha de inicio pasa a ser ahora)
 *     responses:
 *       200:
 *         description: "{ challenge: { startedAt, days, goal } }"
 */
router.get('/', getMyChallenge);
router.post('/start', startMyChallenge);
router.delete('/', leaveMyChallenge);

export default router;
