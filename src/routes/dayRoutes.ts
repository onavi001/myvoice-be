import { Router } from 'express';
import { updateDay, deleteDay, addExerciseToDay, resetDayProgress } from '../controllers/dayController';
import { requireAuth } from '../middleware/auth';
import { requireAiQuota } from '../middleware/aiQuota';
import { applyAdjustment, proposeAdjustment, restoreAdjustment } from '../controllers/sessionAdjustController';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /api/days/{id}:
 *   put:
 *     tags: [Days]
 *     summary: Actualizar día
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
 *     responses:
 *       200:
 *         description: Día actualizado
 *       400:
 *         description: dayName ausente, no es texto o supera 200 caracteres
 * /api/days/{id}/exercises:
 *   post:
 *     tags: [Days]
 *     summary: Agregar ejercicio a un día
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
 *             required: [name]
 *     responses:
 *       201:
 *         description: Ejercicio agregado
 *       400:
 *         description: Datos inválidos o fuera de límites, o el día ya tiene 50 ejercicios
 */

/**
 * @openapi
 * /api/days/{id}:
 *   delete:
 *     tags: [Days]
 *     summary: Eliminar un día con sus ejercicios
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Día eliminado
 *       400:
 *         description: Id inválido
 *       403:
 *         description: El día no es de una rutina del usuario
 *       404:
 *         description: Día no encontrado
 * /api/days/{id}/reset:
 *   put:
 *     tags: [Days]
 *     summary: Desmarcar todos los ejercicios del día
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Progreso del día reiniciado
 *       400:
 *         description: Id inválido
 *       403:
 *         description: El día no es de una rutina del usuario
 *       404:
 *         description: Día no encontrado
 */
router.put('/:id', updateDay);
router.delete('/:id', deleteDay);
router.put('/:id/reset', resetDayProgress);
router.post('/:id/exercises', addExerciseToDay);

/**
 * @openapi
 * /api/days/{id}/adjust:
 *   post:
 *     tags: [Days]
 *     summary: Propuesta de la IA para ajustar la sesión de hoy (no guarda nada)
 *     description: >
 *       Body con al menos un motivo: minutes (10-180), pain (zonas), equipment ('casa' | 'mancuernas' | 'sin equipo'),
 *       busy (máquina ocupada) o note. Cuenta para el límite mensual `aiAdjustSession` (10/mes) solo si sale bien.
 *       Si la IA no responde y solo se pidió menos tiempo, se ajusta con reglas (source = 'rules').
 *     responses:
 *       200:
 *         description: "data: { summary, source: 'ai' | 'rules', changes: [{ exerciseId, action, why, before, after }] }"
 *       403:
 *         description: Día ajeno o rutina diseñada por el coach del usuario
 *       429:
 *         description: Límite mensual alcanzado (error = AI_QUOTA_EXCEEDED)
 *       503:
 *         description: La IA no respondió
 * /api/days/{id}/adjust/apply:
 *   post:
 *     tags: [Days]
 *     summary: Aplica los cambios aceptados hasta expiresAt (fin del día del usuario, máx. 48 h)
 *     responses:
 *       200:
 *         description: Día con los ejercicios ajustados y `adjustment` { summary, appliedAt, expiresAt, originals }
 * /api/days/{id}/adjust/restore:
 *   post:
 *     tags: [Days]
 *     summary: Vuelve los ejercicios a como estaban antes del ajuste
 *     responses:
 *       200:
 *         description: Día restaurado
 */
router.post('/:id/adjust', requireAiQuota('aiAdjustSession'), proposeAdjustment);
router.post('/:id/adjust/apply', applyAdjustment);
router.post('/:id/adjust/restore', restoreAdjustment);

export default router;
