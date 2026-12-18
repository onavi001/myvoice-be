import { Router } from 'express';
import { updateDay, deleteDay, addExerciseToDay, resetDayProgress } from '../controllers/dayController';
import { requireAuth } from '../middleware/auth';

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

router.put('/:id', updateDay);
router.delete('/:id', deleteDay);
router.put('/:id/reset', resetDayProgress);
router.post('/:id/exercises', addExerciseToDay);

export default router;
