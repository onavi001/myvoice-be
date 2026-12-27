import { Router } from 'express';
import { postHandsFreeEvent } from '../controllers/handsFreeController';
import { requireAuth } from '../middleware/auth';

const router = Router();

router.use(requireAuth);

/**
 * @openapi
 * /api/hands-free/events:
 *   post:
 *     tags: [Profile]
 *     summary: Conteos del modo manos libres
 *     description: "Uno de: { type: 'tipShown' }, { type: 'start', source: 'button' | 'tip' } o { type: 'end', commands: { done, next, previous, repeat, moreTime }, unrecognized, error?: 'permission' | 'unavailable' }. Solo conteos: nunca lo que dijo la persona."
 *     responses:
 *       204:
 *         description: Registrado
 *       400:
 *         description: Evento inválido
 *       401:
 *         description: No autenticado
 */
router.post('/events', postHandsFreeEvent);

export default router;
