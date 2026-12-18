import { Router } from 'express';
import { searchVideos, createVideo, updateVideo, deleteVideo } from '../controllers/videoController';
import { requireAuth, requireRole } from '../middleware/auth';

/**
 * @openapi
 * /api/videos:
 *   get:
 *     tags: [Videos]
 *     summary: Buscar videos de YouTube
 *     parameters:
 *       - in: query
 *         name: exerciseName
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Lista de videos
 *       400:
 *         description: exerciseName vacío o de más de 200 caracteres (no gasta cuota de YouTube)
 *       429:
 *         description: La cuenta ya hizo hoy 25 búsquedas que no estaban en caché
 *       502:
 *         description: YouTube no respondió bien (el detalle solo queda en el log)
 *       503:
 *         description: Búsqueda de videos no configurada en el servidor
 *   post:
 *     tags: [Videos]
 *     summary: Crear video
 *     description: Solo enlaces http(s) de YouTube con id de video (se guardan como /embed/ID) o archivos .mp4, .webm, .ogg.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [url]
 *             properties:
 *               url:
 *                 type: string
 *               isCurrent:
 *                 type: boolean
 *     responses:
 *       201:
 *         description: Video creado
 *       400:
 *         description: URL de video no válida
 * /api/videos/{id}:
 *   put:
 *     tags: [Videos]
 *     summary: Actualizar video (solo admin)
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
 *         description: Video actualizado
 *       400:
 *         description: URL de video no válida
 *       403:
 *         description: Solo administradores
 *   delete:
 *     tags: [Videos]
 *     summary: Eliminar video (solo admin)
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       204:
 *         description: Video eliminado
 *       403:
 *         description: Solo administradores
 */

const router = Router();
router.use(requireAuth);

router.get('/', searchVideos);
router.post('/', createVideo);
// Los videos se comparten entre ejercicios de distintos usuarios: solo un admin puede editarlos o borrarlos.
router.put('/:id', requireRole('admin'), updateVideo);
router.delete('/:id', requireRole('admin'), deleteVideo);

export default router;
