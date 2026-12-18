import { Router } from 'express';
import { updateExercise, deleteExercise, generateExercises } from '../controllers/exerciseController';
import { requireAuth } from '../middleware/auth';
import { requireAiQuota } from '../middleware/aiQuota';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /api/exercises/{id}:
 *   put:
 *     tags: [Exercises]
 *     summary: Actualizar ejercicio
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
 *         description: Ejercicio actualizado
 *       400:
 *         description: Datos inválidos. Solo se aplican los campos editables; _id, __v y desconocidos se ignoran.
 */

/**
 * @openapi
 * /api/exercises/generate:
 *   post:
 *     tags: [Exercises]
 *     summary: Generar alternativas para un ejercicio con IA
 *     description: Cuenta para el límite mensual `aiRegenerateExercise` del plan gratis (15/mes). Solo cuentan las respuestas exitosas; los admins no tienen límite.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Generación exitosa
 *       429:
 *         description: Límite mensual alcanzado (error = AI_QUOTA_EXCEEDED)
 */
router.post('/generate', requireAiQuota('aiRegenerateExercise'), generateExercises);
router.put('/:id', updateExercise);
/**
 * @openapi
 * /api/exercises/{id}:
 *   delete:
 *     tags: [Exercises]
 *     summary: Eliminar un ejercicio
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Ejercicio eliminado
 *       400:
 *         description: Id inválido
 *       403:
 *         description: El ejercicio no es de una rutina del usuario
 *       404:
 *         description: Ejercicio no encontrado
 */
router.delete('/:id', deleteExercise);

export default router;
