import { Router } from 'express';
import {
  listUsers,
  updateUser,
  getUserCoachRequest,
  listCoachRequests,
  createCoachRequest,
  approveCoachRequest,
  rejectCoachRequest,
  getGrowth,
  getClientErrors,
  getAiUsage,
  getHandsFreeUsage,
  resolveClientError,
} from '../controllers/adminController';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();

/**
 * @openapi
 * /api/admin/user:
 *   get:
 *     tags: [Admin]
 *     summary: Última solicitud para ser coach del usuario autenticado
 *     responses:
 *       200:
 *         description: La solicitud con los datos del usuario, o null si no hay
 *       403:
 *         description: Solo para usuarios con rol user
 * /api/admin/coach-requests:
 *   post:
 *     tags: [Admin]
 *     summary: Solicitar ser coach
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [message]
 *             properties:
 *               message:
 *                 type: string
 *                 maxLength: 500
 *     responses:
 *       201:
 *         description: Solicitud creada
 *       400:
 *         description: Mensaje vacío o de más de 500 caracteres, o ya hay una solicitud pendiente
 *       403:
 *         description: Solo usuarios pueden solicitar
 *   get:
 *     tags: [Admin]
 *     summary: Listar solicitudes para ser coach (solo admin)
 *     responses:
 *       200:
 *         description: Solicitudes, de la más reciente a la más antigua
 *       403:
 *         description: No es administrador
 * /api/admin/coach-requests/{requestId}/approve:
 *   post:
 *     tags: [Admin]
 *     summary: Aprobar solicitud (el usuario pasa a coach; solo admin)
 *     parameters:
 *       - in: path
 *         name: requestId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Solicitud aprobada
 *       400:
 *         description: Id inválido o el usuario ya no es atleta
 *       404:
 *         description: Solicitud no encontrada
 * /api/admin/coach-requests/{requestId}/reject:
 *   post:
 *     tags: [Admin]
 *     summary: Rechazar solicitud (solo admin)
 *     parameters:
 *       - in: path
 *         name: requestId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Solicitud rechazada
 *       400:
 *         description: Id inválido
 *       404:
 *         description: Solicitud no encontrada
 * /api/admin/users:
 *   get:
 *     tags: [Admin]
 *     summary: Listar usuarios (solo admin)
 *     responses:
 *       200:
 *         description: Usuarios con id, nombre, correo y rol
 * /api/admin/users/{id}:
 *   put:
 *     tags: [Admin]
 *     summary: Editar nombre, correo o rol de un usuario (solo admin)
 *     parameters:
 *       - in: path
 *         name: id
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
 *               username:
 *                 type: string
 *               email:
 *                 type: string
 *               role:
 *                 type: string
 *                 enum: [user, coach, admin]
 *     responses:
 *       200:
 *         description: Usuario actualizado
 *       400:
 *         description: Datos inválidos o correo ya en uso
 *       404:
 *         description: Usuario no encontrado
 *       409:
 *         description: Quitaría el rol al último administrador
 */

/**
 * @openapi
 * /api/admin/growth:
 *   get:
 *     tags: [Admin]
 *     summary: Embudo de usuarios nuevos por semana de registro (solo admin)
 *     description: Registro, rutina creada, primer entrenamiento y vuelta en la 2.ª semana. Incluye `starter`, el embudo del plan de inicio por plan creado (primer entreno, 3 entrenos, 2.ª semana, subió de nivel). Solo conteos.
 *     parameters:
 *       - in: query
 *         name: weeks
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 26
 *           default: 8
 *     responses:
 *       200:
 *         description: Cohortes semanales, totales y personas activas en los últimos 7 días
 *       400:
 *         description: weeks inválido
 * /api/admin/ai-usage:
 *   get:
 *     tags: [Admin]
 *     summary: Uso de la IA por día y modelo (solo admin)
 *     description: Llamadas a cada modelo de Groq (respuestas, cupo agotado, modelo retirado, otros fallos), el cupo diario que quedaba según Groq y las peticiones que se quedaron sin respuesta. Sin datos de usuarios.
 *     parameters:
 *       - in: query
 *         name: days
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 90
 *           default: 14
 *     responses:
 *       200:
 *         description: "{ days: [{ date, requests: { text, vision }, models: [...] }], alert }"
 *       400:
 *         description: days inválido
 * /api/admin/hands-free:
 *   get:
 *     tags: [Admin]
 *     summary: Uso del modo manos libres por día (solo admin)
 *     description: Avisos mostrados, sesiones (y cuántas desde el aviso), comandos, frases no entendidas y errores de micrófono por día, más cuántas personas lo usan y vuelven a usarlo. Solo conteos.
 *     parameters:
 *       - in: query
 *         name: days
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 180
 *           default: 30
 *     responses:
 *       200:
 *         description: "{ days: [{ date, tipShown, sessions, fromTip, commands, unrecognized, permissionDenied, unavailable }], users: { total, returning, activeLast7Days } }"
 *       400:
 *         description: days inválido
 * /api/admin/client-errors:
 *   get:
 *     tags: [Admin]
 *     summary: Errores de la app en los dispositivos de los usuarios (solo admin)
 *     description: Agrupados y sin datos personales; los 100 más recientes primero.
 *     responses:
 *       200:
 *         description: "{ errors: [{ _id, message, source, stack, page, platform, appVersion, count, firstSeen, lastSeen }] }"
 * /api/admin/client-errors/{id}:
 *   delete:
 *     tags: [Admin]
 *     summary: Marcar un error como resuelto (solo admin)
 *     description: Borra el grupo; si vuelve a pasar, aparece como error nuevo.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Borrado
 *       400:
 *         description: Id inválido
 *       404:
 *         description: No existe
 */

/** Usuario autenticado: ver y enviar solicitud para ser coach */
router.get('/user', requireAuth, getUserCoachRequest);
router.post('/coach-requests', requireAuth, createCoachRequest);

/** Solo administradores */
router.use(requireAuth, requireRole('admin'));
router.get('/users', listUsers);
router.put('/users/:id', updateUser);
router.get('/coach-requests', listCoachRequests);
router.post('/coach-requests/:requestId/approve', approveCoachRequest);
router.post('/coach-requests/:requestId/reject', rejectCoachRequest);
router.get('/growth', getGrowth);
router.get('/client-errors', getClientErrors);
router.get('/ai-usage', getAiUsage);
router.get('/hands-free', getHandsFreeUsage);
router.delete('/client-errors/:id', resolveClientError);

export default router;
