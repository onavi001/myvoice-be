import { Router } from 'express';
import {
  listProgress,
  createProgress,
  updateProgress,
  deleteProgress,
  clearProgress,
} from '../controllers/progressController';
import { requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /api/progress:
 *   get:
 *     tags: [Progress]
 *     summary: Listar progreso del usuario
 *     responses:
 *       200:
 *         description: Lista de progreso
 *   post:
 *     tags: [Progress]
 *     summary: Registrar progreso
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [routineId, routineName, dayId, dayName, exerciseId, exerciseName, sets, reps]
 *     responses:
 *       201:
 *         description: Progreso creado
 *       404:
 *         description: El ejercicio no está en ese día, el día no está en esa rutina o la rutina no es del usuario
 *       400:
 *         description: Datos inválidos o fuera de límites (series ≤ 100, repeticiones ≤ 1000, peso ≤ 2000, notas ≤ 4000), fecha futura, o la cuenta ya tiene 20000 registros
 * /api/progress/{id}:
 *   put:
 *     tags: [Progress]
 *     summary: Actualizar progreso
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
 *         description: Progreso actualizado
 *       400:
 *         description: Datos inválidos o fuera de límites
 *       404:
 *         description: Progreso no encontrado, o los ids nuevos no son de un ejercicio del usuario (si no cambian, no se comprueban)
 *   delete:
 *     tags: [Progress]
 *     summary: Eliminar progreso
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Progreso eliminado
 */

router.get('/', listProgress);
router.post('/', createProgress);
/**
 * @openapi
 * /api/progress:
 *   delete:
 *     tags: [Progress]
 *     summary: Borrar todo el progreso del usuario
 *     responses:
 *       200:
 *         description: Progreso borrado
 */
router.delete('/', clearProgress);
router.put('/:id', updateProgress);
router.delete('/:id', deleteProgress);

export default router;
