import { Router } from 'express';
import { getAppVersion } from '../controllers/appController';

const router = Router();

/**
 * @openapi
 * /api/app/version:
 *   get:
 *     tags: [App]
 *     summary: Versiones mínima y actual de la app móvil
 *     parameters:
 *       - in: query
 *         name: platform
 *         required: true
 *         schema:
 *           type: string
 *           enum: [android, ios]
 *     responses:
 *       200:
 *         description: Configuración de versión para la plataforma
 *       400:
 *         description: Plataforma inválida
 */
router.get('/version', getAppVersion);

export default router;
