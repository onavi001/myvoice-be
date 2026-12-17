import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { isObjectIdString } from '../utils/objectId';
import { updateExerciseSchema } from '../validators/routineValidators';
import { deleteExerciseService, generateExercisesService, updateExerciseService } from '../services/exerciseService';
import { generateExercisesSchema } from '../validators/exerciseValidators';
import { limitIssueMessage } from '../validators/limits';

// PUT /api/exercises/:id - Actualizar ejercicio
export const updateExercise = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de ejercicio inválido');
  try {
    const parsed = updateExerciseSchema.safeParse(req.body);
    if (!parsed.success)
      return sendError(
        res,
        400,
        limitIssueMessage(parsed.error.issues) ?? 'Datos de ejercicio inválidos',
        parsed.error.issues
      );
    const result = await updateExerciseService(userId, id, parsed.data);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Ejercicio actualizado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al actualizar ejercicio');
  }
};

// DELETE /api/exercises/:id - Eliminar ejercicio
export const deleteExercise = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de ejercicio inválido');
  try {
    const result = await deleteExerciseService(userId, id);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Ejercicio eliminado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al eliminar ejercicio');
  }
};

// POST /api/exercises/generate - Alternativas para reemplazar un ejercicio concreto
export const generateExercises = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');

  const parsed = generateExercisesSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'Datos invalidos: se requiere exerciseToChangeId');
  }

  try {
    const result = await generateExercisesService(userId, parsed.data);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Alternativas generadas correctamente', result.data);
  } catch (error) {
    console.error('[generateExercises]', error);
    return sendError(res, 500, 'Error al generar alternativas');
  }
};
