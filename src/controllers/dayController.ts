import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { isObjectIdString } from '../utils/objectId';
import { addExerciseSchema, renameDaySchema } from '../validators/routineValidators';
import {
  addExerciseToDayService,
  deleteDayService,
  resetDayProgressService,
  updateDayService,
} from '../services/dayService';
import { limitIssueMessage } from '../validators/limits';

// PUT /api/days/:id - Actualizar día
export const updateDay = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de día inválido');
  try {
    const parsed = renameDaySchema.safeParse(req.body);
    if (!parsed.success)
      return sendError(
        res,
        400,
        limitIssueMessage(parsed.error.issues) ?? 'Nombre de día inválido',
        parsed.error.issues
      );
    const result = await updateDayService(userId, id, parsed.data.dayName);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Día actualizado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al actualizar día');
  }
};

// DELETE /api/days/:id - Eliminar día
export const deleteDay = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de día inválido');
  try {
    const result = await deleteDayService(userId, id);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Día eliminado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al eliminar día');
  }
};

// PUT /api/days/:id/reset - Reiniciar progreso de ejercicios del día
export const resetDayProgress = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de día inválido');
  try {
    const result = await resetDayProgressService(userId, id);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Progreso del día reiniciado', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al reiniciar día');
  }
};

// POST /api/days/:id/exercises - Crear ejercicio en día
export const addExerciseToDay = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de día inválido');
  try {
    const parsed = addExerciseSchema.safeParse(req.body);
    if (!parsed.success)
      return sendError(
        res,
        400,
        limitIssueMessage(parsed.error.issues) ?? 'Datos de ejercicio inválidos',
        parsed.error.issues
      );
    const result = await addExerciseToDayService(userId, id, parsed.data);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 201, 'Ejercicio creado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al crear ejercicio');
  }
};
