import { Request, Response } from 'express';
import { z } from 'zod';
import { GRADUATION_MODES } from '../models/StarterGraduation';
import { graduateStarterPlan } from '../services/graduationService';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { isObjectIdString } from '../utils/objectId';

const graduateSchema = z.object({ mode: z.enum(GRADUATION_MODES) });

// POST /api/routines/:routineId/graduate - Graduarse del plan de inicio
export const graduateRoutine = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const routineId = String(req.params.routineId);
  if (!isObjectIdString(routineId)) return sendError(res, 400, 'Id de rutina inválido');
  const parsed = graduateSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'Modo de graduación inválido');
  try {
    const result = await graduateStarterPlan(userId, routineId, parsed.data.mode);
    if (!result.ok) return sendError(res, result.status, result.message);
    const { routine, created } = result.data;
    return sendSuccess(res, created ? 201 : 200, '¡Te graduaste del plan de inicio!', { routine });
  } catch (error) {
    return sendError(res, 500, 'No se pudo completar la graduación');
  }
};
