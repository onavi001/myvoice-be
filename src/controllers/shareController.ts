import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { getSharedRoutine, shareRoutine, unshareRoutine } from '../services/shareService';

// POST /api/routines/:routineId/share - Crear (o devolver) el enlace para compartir
export const createShareLink = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const result = await shareRoutine(userId, req.params.routineId);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Enlace listo', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al crear el enlace');
  }
};

// DELETE /api/routines/:routineId/share - Dejar de compartir
export const deleteShareLink = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const result = await unshareRoutine(userId, req.params.routineId);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'La rutina ya no se comparte', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al dejar de compartir');
  }
};

// GET /api/shared-routines/:code - Ver una rutina compartida (público)
export const getSharedRoutineByCode = async (req: Request, res: Response) => {
  try {
    const routine = await getSharedRoutine(req.params.code);
    if (!routine) return sendError(res, 404, 'Este enlace ya no está disponible');
    return sendSuccess(res, 200, 'Rutina compartida', routine);
  } catch (error) {
    return sendError(res, 500, 'Error al obtener la rutina');
  }
};
