import { Router } from 'express';
import {
  listRoutines,
  createRoutine,
  getRoutine,
  updateRoutine,
  deleteRoutine,
  addDayToRoutine,
  resetRoutineProgress,
  generateRoutine,
  generateRoutineFromImportHandler,
  getSessionExercisePlan,
} from '../controllers/routineController';
import { requireAuth } from '../middleware/auth';
import { requireAiQuota } from '../middleware/aiQuota';

const router = Router();
router.use(requireAuth);

/**
 * @openapi
 * /api/routines:
 *   get:
 *     tags: [Routines]
 *     summary: Listar rutinas del usuario o coach
 *     responses:
 *       200:
 *         description: Lista de rutinas
 * /api/routines/{routineId}:
 *   get:
 *     tags: [Routines]
 *     summary: Obtener rutina por ID
 *     parameters:
 *       - in: path
 *         name: routineId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Rutina encontrada
 *   put:
 *     tags: [Routines]
 *     summary: Actualizar rutina
 *     parameters:
 *       - in: path
 *         name: routineId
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
 *         description: Rutina actualizada
 * /api/routines/{routineId}/days:
 *   post:
 *     tags: [Routines]
 *     summary: Agregar día a rutina
 *     parameters:
 *       - in: path
 *         name: routineId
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
 *       201:
 *         description: Día agregado
 *       400:
 *         description: Datos de día inválidos (dayName es obligatorio)
 */

router.get('/', listRoutines);
router.post('/', createRoutine);
/**
 * @openapi
 * /api/routines/generate:
 *   post:
 *     tags: [Routines]
 *     summary: Generar un borrador de rutina con IA
 *     description: Cuenta para el límite mensual `aiGenerate` del plan gratis (5/mes). Solo cuentan las respuestas exitosas; los admins no tienen límite.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Generación exitosa
 *       429:
 *         description: Límite mensual alcanzado (error = AI_QUOTA_EXCEEDED)
 */
router.post('/generate', requireAiQuota('aiGenerate'), generateRoutine);
/**
 * @openapi
 * /api/routines/generate-from-import:
 *   post:
 *     tags: [Routines]
 *     summary: Importar una rutina desde texto o imágenes con IA
 *     description: Cuenta para el límite mensual `aiImport` del plan gratis (3/mes). Solo cuentan las respuestas exitosas; los admins no tienen límite.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Generación exitosa
 *       400:
 *         description: Sin imágenes ni texto legible
 *       422:
 *         description: La IA no pudo leer una rutina en el material enviado
 *       429:
 *         description: Límite mensual alcanzado (error = AI_QUOTA_EXCEEDED)
 *       503:
 *         description: La importación con IA no está configurada en el servidor
 */
router.post('/generate-from-import', requireAiQuota('aiImport'), generateRoutineFromImportHandler);
router.post('/session-plan', getSessionExercisePlan);
router.get('/:routineId', getRoutine);
router.put('/:routineId', updateRoutine);
router.put('/:routineId/reset', resetRoutineProgress);
router.delete('/:routineId', deleteRoutine);
router.post('/:routineId/days', addDayToRoutine);

export default router;
