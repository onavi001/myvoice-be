import { Router } from 'express';
import {
  listClients,
  getClientProfile,
  updateClientProfile,
  listClientRoutines,
  listClientProgress,
  assignClientRoutine,
  removeClient,
} from '../controllers/coachController';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();

router.use(requireAuth, requireRole('coach'));

/**
 * @openapi
 * /api/clients:
 *   get:
 *     tags: [Clients]
 *     summary: Listar los clientes del coach con su actividad reciente
 *     parameters:
 *       - in: query
 *         name: timezoneOffset
 *         schema:
 *           type: number
 *         description: Desfase de la zona horaria del dispositivo, para calcular "hoy" y "esta semana"
 *     responses:
 *       200:
 *         description: Clientes
 * /api/clients/{clientId}:
 *   get:
 *     tags: [Clients]
 *     summary: Perfil de un cliente (incluye las notas privadas del coach)
 *     parameters:
 *       - in: path
 *         name: clientId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Perfil del cliente
 *       400:
 *         description: Id inválido
 *       404:
 *         description: No es cliente de este coach
 *   put:
 *     tags: [Clients]
 *     summary: Editar objetivos, notas y notas privadas del cliente
 *     parameters:
 *       - in: path
 *         name: clientId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               goals:
 *                 oneOf:
 *                   - type: string
 *                   - type: array
 *                     items:
 *                       type: string
 *               notes:
 *                 type: string
 *               coachNotes:
 *                 type: string
 *                 maxLength: 2000
 *     responses:
 *       200:
 *         description: Cliente actualizado
 *       400:
 *         description: Id inválido, datos que no son texto o fuera de límites (los mismos del perfil)
 *       404:
 *         description: No es cliente de este coach
 *   delete:
 *     tags: [Clients]
 *     summary: Quitar al cliente de la lista del coach
 *     parameters:
 *       - in: path
 *         name: clientId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Cliente eliminado de la lista
 *       400:
 *         description: Id inválido o no hay relación activa
 * /api/clients/{clientId}/routines:
 *   get:
 *     tags: [Clients]
 *     summary: Rutinas del cliente
 *     parameters:
 *       - in: path
 *         name: clientId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Rutinas
 *       400:
 *         description: Id inválido
 *       404:
 *         description: No es cliente de este coach
 *   post:
 *     tags: [Clients]
 *     summary: Asignar al cliente una copia de una rutina del coach
 *     parameters:
 *       - in: path
 *         name: clientId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [routineId, name]
 *             properties:
 *               routineId:
 *                 type: string
 *               name:
 *                 type: string
 *                 maxLength: 80
 *               message:
 *                 type: string
 *                 maxLength: 500
 *     responses:
 *       201:
 *         description: Rutina asignada
 *       400:
 *         description: Datos inválidos, mensaje que no es texto, o el cliente ya tiene 100 rutinas
 *       403:
 *         description: La rutina no es del coach
 *       404:
 *         description: Cliente o rutina no encontrados
 * /api/clients/{clientId}/progress:
 *   get:
 *     tags: [Clients]
 *     summary: Progreso del cliente
 *     parameters:
 *       - in: path
 *         name: clientId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: routineId
 *         schema:
 *           type: string
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Registros de progreso
 *       400:
 *         description: Id o fecha inválidos
 *       404:
 *         description: No es cliente de este coach
 */

router.get('/', listClients);
router.get('/:clientId/progress', listClientProgress);
router.get('/:clientId/routines', listClientRoutines);
router.post('/:clientId/routines', assignClientRoutine);
router.get('/:clientId', getClientProfile);
router.put('/:clientId', updateClientProfile);
router.delete('/:clientId', removeClient);

export default router;
