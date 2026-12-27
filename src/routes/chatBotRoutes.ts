import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { chatBotDailyLimit } from '../middleware/chatBotDailyLimit';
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
 *         description: Más de 30 mensajes en 24 horas desde el primero (error = CHATBOT_DAILY_LIMIT_EXCEEDED); el mensaje dice cuándo volver
 */
router.post('/', chatBotDailyLimit, postChatBot);

export default router;
