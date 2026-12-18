import { Router } from 'express';
import {
  getMyCoachOverview,
  listCoaches,
  getCoachByCode,
  requestCoach,
  requestCoachByCode,
  getCoachProfile,
  markAssignmentSeen,
  leaveCoach,
  getCoachRequests,
  acceptCoachRequest,
  rejectCoachRequest,
} from '../controllers/coachController';
import { requireAuth } from '../middleware/auth';

/**
 * @openapi
 * /api/coaches:
 *   get:
 *     tags: [Coaches]
 *     summary: Listar coaches
 *     responses:
 *       200:
 *         description: Lista de coaches
 * /api/coaches/requests:
 *   post:
 *     tags: [Coaches]
 *     summary: Solicitar coach (usuario)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id]
 *             properties:
 *               id:
 *                 type: string
 *                 description: ID del coach
 *     responses:
 *       400:
 *         description: id ausente o no es texto
 *       201:
 *         description: Solicitud enviada
 *   get:
 *     tags: [Coaches]
 *     summary: Ver solicitudes pendientes (coach)
 *     responses:
 *       200:
 *         description: Lista de solicitudes
 * /api/coaches/accept:
 *   post:
 *     tags: [Coaches]
 *     summary: Aceptar solicitud de coach
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id]
 *             properties:
 *               id:
 *                 type: string
 *                 description: ID del usuario que envió la solicitud
 *     responses:
 *       400:
 *         description: id ausente o no es texto
 *       201:
 *         description: Solicitud aceptada
 * /api/coaches/reject:
 *   post:
 *     tags: [Coaches]
 *     summary: Rechazar solicitud de coach
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id]
 *             properties:
 *               id:
 *                 type: string
 *                 description: ID del usuario que envió la solicitud
 *     responses:
 *       400:
 *         description: id ausente o no es texto
 *       201:
 *         description: Solicitud rechazada
 */

const router = Router();

router.get('/', listCoaches);
/**
 * @openapi
 * /api/coaches/code/{code}:
 *   get:
 *     tags: [Coaches]
 *     summary: Buscar un coach por su código de invitación
 *     parameters:
 *       - in: path
 *         name: code
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Datos públicos del coach
 *       400:
 *         description: Código inválido
 *       404:
 *         description: Coach no encontrado con ese código
 * /api/coaches/profile:
 *   get:
 *     tags: [Coaches]
 *     summary: Perfil del coach autenticado (código de invitación y límites)
 *     responses:
 *       200:
 *         description: Perfil de coach
 *       403:
 *         description: Solo coaches
 * /api/coaches/my-coach:
 *   get:
 *     tags: [Coaches]
 *     summary: Estado del atleta con su coach (coach actual, solicitudes pendientes y rutinas asignadas sin ver)
 *     responses:
 *       200:
 *         description: Estado de coach
 * /api/coaches/join:
 *   post:
 *     tags: [Coaches]
 *     summary: Solicitar un coach con su código de invitación
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [code]
 *             properties:
 *               code:
 *                 type: string
 *     responses:
 *       201:
 *         description: Solicitud enviada
 *       400:
 *         description: Código inválido, ya tiene coach o ya hay una solicitud pendiente
 *       403:
 *         description: Solo usuarios pueden solicitar coaches
 *       404:
 *         description: Coach no encontrado con ese código
 * /api/coaches/assignments/{routineId}/seen:
 *   post:
 *     tags: [Coaches]
 *     summary: Marcar como vista una rutina asignada por el coach
 *     parameters:
 *       - in: path
 *         name: routineId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Marcada como vista
 *       400:
 *         description: Id inválido
 *       404:
 *         description: Rutina no encontrada
 * /api/coaches/leave:
 *   post:
 *     tags: [Coaches]
 *     summary: Dejar al coach actual o cancelar la solicitud pendiente
 *     responses:
 *       200:
 *         description: Listo
 *       400:
 *         description: No tiene coach ni solicitudes pendientes
 *       403:
 *         description: Solo usuarios pueden dejar a un coach
 */
router.get('/code/:code', getCoachByCode);
router.use(requireAuth);
router.get('/profile', getCoachProfile);
router.get('/my-coach', getMyCoachOverview);
router.post('/join', requestCoachByCode);
router.post('/assignments/:routineId/seen', markAssignmentSeen);
router.post('/leave', leaveCoach);
router.post('/requests', requestCoach);
router.get('/requests', getCoachRequests);
router.post('/accept', acceptCoachRequest);
router.post('/reject', rejectCoachRequest);

export default router;
