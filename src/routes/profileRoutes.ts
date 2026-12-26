import { Router } from 'express';
import {
  getProfile,
  updateProfile,
  deleteAccount,
  getTrainingProfile,
  updateTrainingProfile,
  getAiUsage,
} from '../controllers/profileController';
import { requireAuth } from '../middleware/auth';
import { passwordAttemptLimiter } from '../middleware/passwordAttemptLimiter';

const router = Router();
router.use(requireAuth);
router.use(passwordAttemptLimiter);

/**
 * @openapi
 * /api/profile:
 *   get:
 *     tags: [Profile]
 *     summary: Obtener el perfil del usuario autenticado
 *     responses:
 *       200:
 *         description: Perfil del usuario
 *   put:
 *     tags: [Profile]
 *     summary: Actualizar el perfil del usuario autenticado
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
 *               password:
 *                 type: string
 *                 description: Contraseña nueva (mínimo 8 caracteres); vacía no la cambia
 *               oldPassword:
 *                 type: string
 *                 description: Contraseña actual; obligatoria para cambiar la contraseña o el correo
 *               bio:
 *                 type: string
 *               goals:
 *                 description: Lista o texto separado por comas; se guarda como lista sin elementos vacíos
 *                 oneOf:
 *                   - type: array
 *                     items:
 *                       type: string
 *                   - type: string
 *               notes:
 *                 type: string
 *     responses:
 *       200:
 *         description: >
 *           Perfil actualizado. Si cambió la contraseña, el servidor cierra las demás sesiones
 *           y `data.token` trae un token nuevo para este dispositivo.
 *       400:
 *         description: Datos inválidos o contraseña anterior incorrecta
 *       401:
 *         description: Token inválido, expirado o sesión cerrada por un cambio de contraseña
 *       429:
 *         description: Demasiadas contraseñas fallidas en 15 minutos (error = PASSWORD_ATTEMPTS_EXCEEDED)
 */

/**
 * @openapi
 * /api/profile/training:
 *   get:
 *     tags: [Profile]
 *     summary: Obtener perfil de entrenamiento guardado (sexo, altura, peso, tiempo)
 *     responses:
 *       200:
 *         description: Perfil de entrenamiento o null si aún no existe
 *   put:
 *     tags: [Profile]
 *     summary: Guardar perfil de entrenamiento del usuario
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               biologicalSex:
 *                 type: string
 *                 enum: [masculino, femenino]
 *               heightCm:
 *                 type: number
 *               weightKg:
 *                 type: number
 *               sessionDurationMin:
 *                 type: number
 *     responses:
 *       200:
 *         description: Perfil guardado
 */

/**
 * @openapi
 * /api/profile/ai-usage:
 *   get:
 *     tags: [Profile]
 *     summary: Uso mensual de funciones de IA y límites del plan gratis
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "data: { month: 'YYYY-MM' (UTC), unlimited, limits, counts, hasCreatedAiRoutine }. counts va por función (aiGenerate, aiImport, aiRegenerateExercise, aiAdjustSession); hasCreatedAiRoutine es true si el usuario generó o importó una rutina con IA en cualquier mes"
 */
router.get('/ai-usage', getAiUsage);
router.get('/training', getTrainingProfile);
router.put('/training', updateTrainingProfile);
router.get('/', getProfile);
router.put('/', updateProfile);

/**
 * @openapi
 * /api/profile:
 *   delete:
 *     tags: [Profile]
 *     summary: Borrar la cuenta y todos sus datos
 *     description: "Pide la contraseña, o un ID token de Google del mismo correo (cuentas creadas con Google). Borra rutinas propias, progreso, uso de IA, comentarios y solicitudes. Si era coach, sus clientes quedan libres y conservan sus rutinas."
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             oneOf:
 *               - type: object
 *                 required: [password]
 *                 properties:
 *                   password: { type: string }
 *               - type: object
 *                 required: [googleIdToken]
 *                 properties:
 *                   googleIdToken: { type: string }
 *     responses:
 *       200: { description: Cuenta borrada }
 *       400: { description: Falta la confirmación, la contraseña es incorrecta o la cuenta de Google es de otro correo }
 *       401: { description: El token de Google no es válido }
 *       409: { description: Es el único administrador }
 *       429: { description: Demasiadas contraseñas fallidas en 15 minutos (error = PASSWORD_ATTEMPTS_EXCEEDED) }
 */
router.delete('/', deleteAccount);

export default router;
