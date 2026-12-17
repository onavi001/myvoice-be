import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { createVideoSchema, INVALID_VIDEO_URL, updateVideoSchema } from '../validators/videoValidators';
import {
  createVideoService,
  deleteVideoService,
  searchVideosService,
  updateVideoService,
} from '../services/videoService';
import { takeYoutubeSearch } from '../services/videoSearchQuota';
import { LIMITS } from '../validators/limits';

// GET /api/videos?exerciseName=... - Buscar videos de YouTube
export const searchVideos = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const exerciseName = typeof req.query.exerciseName === 'string' ? req.query.exerciseName.trim() : '';
    if (!exerciseName) return sendError(res, 400, 'Faltan parámetros requeridos');
    // Igual que el nombre de un ejercicio guardado; así no se gasta cuota de YouTube ni caché en textos enormes.
    if (exerciseName.length > LIMITS.name) {
      return sendError(res, 400, `Nombre del ejercicio: máximo ${LIMITS.name} caracteres`);
    }
    const result = await searchVideosService(exerciseName, () => takeYoutubeSearch(userId));
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Videos obtenidos correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error interno del servidor');
  }
};

// POST /api/videos - Crear video
export const createVideo = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const parsed = createVideoSchema.safeParse(req.body);
    if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message ?? INVALID_VIDEO_URL);
    const result = await createVideoService(parsed.data);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 201, 'Video creado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al crear video');
  }
};

// PUT /api/videos/:id - Actualizar video
export const updateVideo = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  try {
    const parsed = updateVideoSchema.safeParse(req.body);
    if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message ?? INVALID_VIDEO_URL);
    const result = await updateVideoService(id, parsed.data);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Video actualizado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al actualizar video');
  }
};

// DELETE /api/videos/:id - Eliminar video
export const deleteVideo = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  try {
    const result = await deleteVideoService(id);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Video eliminado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al eliminar video');
  }
};
