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
 *   post:
 *     tags: [Videos]
 *     summary: Crear video
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       201:
 *         description: Video creado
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
