import { Router } from 'express';
import { recordClientError } from '../services/clientErrorService';

const router = Router();

/**
 * @openapi
 * /api/client-errors:
 *   post:
 *     tags: [App]
 *     summary: Recibir un error de la app (web o Android)
 *     description: >
 *       Sin autenticación: el error puede pasar antes de entrar. Se agrupa por fuente, plataforma, mensaje y primera
 *       línea del stack, sin usuario ni datos personales (se quitan correos, tokens, URLs y números largos). Como
 *       mucho 500 grupos; cada uno se borra a los 30 días sin errores nuevos. Siempre responde 204.
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [message, source, platform]
 *             properties:
 *               message: { type: string, maxLength: 5000 }
 *               stack: { type: string, maxLength: 20000 }
 *               source: { type: string, enum: [render, error, promise] }
 *               page: { type: string, example: /routine/123 }
 *               platform: { type: string, enum: [android, web] }
 *               appVersion: { type: string, example: 1.1.35 }
 *     responses:
 *       204:
 *         description: Recibido (se guarde o no)
 *       429:
 *         description: Demasiados informes desde esta conexión
 */
router.post('/', async (req, res) => {
  await recordClientError(req.body);
  res.status(204).end();
});

export default router;
