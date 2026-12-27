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
import { createShareLink, deleteShareLink } from '../controllers/shareController';
import { graduateRoutine } from '../controllers/graduationController';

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
 *   post:
 *     tags: [Routines]
 *     summary: Crear rutina
 *     description: "`starterPlan: true` marca el plan de inicio que devolvió /generate; la rutina empieza en `starterStage: 1`."
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *     responses:
 *       201:
 *         description: Rutina creada
 *       400:
 *         description: Datos inválidos o fuera de límites (Textos con máximo de caracteres, listas de hasta 30 elementos, hasta 60 días y 50 ejercicios por día; series ≤ 100, repeticiones ≤ 1000, peso ≤ 2000. El mensaje dice qué límite se superó.), o la cuenta ya tiene 100 rutinas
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
 *     description: "Cuerpo `{ routineData: { name?, days, starterStage? } }`. `starterStage` (1-3) solo cambia en un plan de inicio."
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
 *       400:
 *         description: Datos inválidos o fuera de límites (Textos con máximo de caracteres, listas de hasta 30 elementos, hasta 60 días y 50 ejercicios por día; series ≤ 100, repeticiones ≤ 1000, peso ≤ 2000. El mensaje dice qué límite se superó.)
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
 *         description: Datos de día inválidos (dayName es obligatorio), fuera de límites, o la rutina ya tiene 60 días
 */

router.get('/', listRoutines);
router.post('/', createRoutine);
/**
 * @openapi
 * /api/routines/generate:
 *   post:
 *     tags: [Routines]
 *     summary: Generar un borrador de rutina con IA
 *     description: Cuenta para el límite mensual `aiGenerate` del plan gratis (5/mes). Solo cuentan las respuestas exitosas; los admins no tienen límite. Un principiante sin notas recibe el plan de inicio (sin IA, `starterPlan: true`, no cuenta); `focus` opcional (equilibrado, pierna_gluteo, tren_superior).
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Generación exitosa
 *       400:
 *         description: Nombre de más de 120 caracteres, notas de más de 1000, u objetivo, nivel, equipo o sexo biológico que no existen (no llama a la IA)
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
 *         description: Sin imágenes ni texto legible, o nombre o notas demasiado largos
 *       422:
 *         description: La IA no pudo leer una rutina en el material enviado
 *       429:
 *         description: Límite mensual alcanzado (error = AI_QUOTA_EXCEEDED)
 *       503:
 *         description: La importación con IA no está configurada en el servidor
 */
router.post('/generate-from-import', requireAiQuota('aiImport'), generateRoutineFromImportHandler);
/**
 * @openapi
 * /api/routines/session-plan:
 *   post:
 *     tags: [Routines]
 *     summary: Calcular cuántos ejercicios caben en una sesión según objetivo, nivel, equipo y duración
 *     description: Valores ausentes o fuera de rango se reemplazan por los de por defecto o se recortan (altura 120–230 cm, peso 30–250 kg, duración 20–180 min).
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Plan de sesión calculado
 * /api/routines/{routineId}/reset:
 *   put:
 *     tags: [Routines]
 *     summary: Desmarcar todos los ejercicios de la rutina
 *     parameters:
 *       - in: path
 *         name: routineId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Progreso de la rutina reiniciado
 *       400:
 *         description: Id inválido
 *       403:
 *         description: Sin acceso a la rutina
 *       404:
 *         description: Rutina no encontrada
 * /api/routines/{routineId}:
 *   delete:
 *     tags: [Routines]
 *     summary: Eliminar la rutina con sus días y ejercicios
 *     parameters:
 *       - in: path
 *         name: routineId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Rutina eliminada
 *       400:
 *         description: Id inválido
 *       403:
 *         description: Sin acceso a la rutina
 *       404:
 *         description: Rutina no encontrada
 */
router.post('/session-plan', getSessionExercisePlan);
/**
 * @openapi
 * /api/routines/{routineId}/share:
 *   post:
 *     tags: [Routines]
 *     summary: Crear (o devolver) el enlace para compartir la rutina
 *     description: Solo el dueño. El código es estable hasta dejar de compartir.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ shareCode }"
 *       403:
 *         description: La rutina no es tuya
 *       404:
 *         description: Rutina no encontrada
 *   delete:
 *     tags: [Routines]
 *     summary: Dejar de compartir (el enlace deja de funcionar)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Ya no se comparte
 *       403:
 *         description: La rutina no es tuya
 */
/**
 * @openapi
 * /api/routines/{routineId}/graduate:
 *   post:
 *     tags: [Routines]
 *     summary: Graduarse del plan de inicio
 *     description: >
 *       standard crea al instante un «Plan intermedio» (sin IA) con los mismos días, lugar y enfoque, variantes más
 *       difíciles y más volumen; el plan de inicio se conserva. ai solo registra la elección (la rutina la crea la IA
 *       desde la app). Solo para planes de inicio propios.
 *     parameters:
 *       - in: path
 *         name: routineId
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [mode]
 *             properties:
 *               mode: { type: string, enum: [standard, ai] }
 *     responses:
 *       201:
 *         description: "Plan intermedio creado: { routine }"
 *       200:
 *         description: "Graduación con IA registrada: { routine: null }"
 *       400:
 *         description: Id o modo inválido, no es un plan de inicio, o tope de rutinas
 *       403:
 *         description: La rutina es de otra persona
 *       404:
 *         description: Rutina no encontrada
 */
router.post('/:routineId/graduate', graduateRoutine);
router.post('/:routineId/share', createShareLink);
router.delete('/:routineId/share', deleteShareLink);
router.get('/:routineId', getRoutine);
router.put('/:routineId', updateRoutine);
router.put('/:routineId/reset', resetRoutineProgress);
router.delete('/:routineId', deleteRoutine);
router.post('/:routineId/days', addDayToRoutine);

export default router;
