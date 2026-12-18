import express, { Router } from 'express';
import { recordCspReports } from '../services/cspReportService';

const router = Router();

// Los navegadores mandan los informes como application/csp-report o application/reports+json, que el
// express.json general no lee. Un cuerpo ilegible se ignora: responder un error no le sirve al navegador.
const parseReports = express.json({
  type: ['application/csp-report', 'application/reports+json', 'application/json'],
  limit: '32kb',
});

/**
 * @openapi
 * /api/csp-report:
 *   post:
 *     tags: [App]
 *     summary: Recibir informes de la política CSP de la web
 *     description: >
 *       Lo llama el navegador (report-uri de Content-Security-Policy-Report-Only), sin autenticación. Guarda cada
 *       bloqueo agrupado por directiva, origen bloqueado y ruta de la página (sin parámetros ni ids). Como mucho
 *       500 grupos; cada uno se borra a los 30 días sin informes nuevos. Siempre responde 204.
 *     requestBody:
 *       content:
 *         application/csp-report:
 *           schema:
 *             type: object
 *             properties:
 *               csp-report:
 *                 type: object
 *                 properties:
 *                   document-uri: { type: string }
 *                   effective-directive: { type: string }
 *                   blocked-uri: { type: string }
 *         application/reports+json:
 *           schema:
 *             type: array
 *             items:
 *               type: object
 *               properties:
 *                 type: { type: string, example: csp-violation }
 *                 body:
 *                   type: object
 *                   properties:
 *                     documentURL: { type: string }
 *                     effectiveDirective: { type: string }
 *                     blockedURL: { type: string }
 *     responses:
 *       204:
 *         description: Recibido (se guarde o no)
 *       429:
 *         description: Demasiados informes desde esta conexión
 */
router.post(
  '/',
  (req, res, next) => parseReports(req, res, (error?: unknown) => (error ? res.status(204).end() : next())),
  async (req, res) => {
    await recordCspReports(req.body);
    res.status(204).end();
  }
);

export default router;
