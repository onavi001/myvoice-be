import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { chatBotLimiter } from '../middleware/chatBotLimiter';
import { postChatBot } from '../controllers/chatBotController';

const router = Router();

router.use(requireAuth);
/**
 * @openapi
 * /api/chatBot:
 *   post:
 *     tags: [ChatBot]
 *     summary: Preguntar al coach IA con contexto de la rutina activa
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [prompt]
 *             properties:
 *               prompt: { type: string, maxLength: 500 }
 *               selectedRoutineId: { type: string }
 *               chatHistory:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     query: { type: string }
 *                     response: { type: string }
 *     responses:
 *       200:
 *         description: Respuesta generada (data.content)
 *       400:
 *         description: Prompt inválido o demasiado largo
 *       401:
 *         description: No autenticado
 *       429:
 *         description: Más de 40 mensajes en una hora (error = CHATBOT_RATE_LIMIT_EXCEEDED)
 */
router.post('/', chatBotLimiter, postChatBot);

export default router;
