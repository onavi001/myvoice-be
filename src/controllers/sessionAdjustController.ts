import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { isObjectIdString } from '../utils/objectId';
import { adjustSessionSchema, applySessionAdjustmentSchema } from '../validators/sessionAdjustValidators';
import {
  applySessionAdjustment,
  proposeSessionAdjustment,
  restoreSessionAdjustment,
} from '../services/sessionAdjustService';

const firstIssue = (issues: { message: string }[]) => issues[0]?.message ?? 'Datos inválidos';

// POST /api/days/:id/adjust - Propuesta de la IA para la sesión de hoy (no cambia nada)
export const proposeAdjustment = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de día inválido');
  const parsed = adjustSessionSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, firstIssue(parsed.error.issues), parsed.error.issues);
  try {
    const result = await proposeSessionAdjustment(userId, id, parsed.data);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Propuesta de ajuste', result.data);
  } catch (error) {
    console.error('[proposeAdjustment]', error);
    return sendError(res, 500, 'Error al ajustar la sesión');
  }
};

// POST /api/days/:id/adjust/apply - Aplica los cambios aceptados hasta el final del día
export const applyAdjustment = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de día inválido');
  const parsed = applySessionAdjustmentSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, firstIssue(parsed.error.issues), parsed.error.issues);
  try {
    const result = await applySessionAdjustment(userId, id, parsed.data);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Sesión ajustada para hoy', result.data);
  } catch (error) {
    console.error('[applyAdjustment]', error);
    return sendError(res, 500, 'Error al aplicar el ajuste');
  }
};

// POST /api/days/:id/adjust/restore - Vuelve a la sesión original
export const restoreAdjustment = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de día inválido');
  try {
    const result = await restoreSessionAdjustment(userId, id);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Sesión original restaurada', result.data);
  } catch (error) {
    console.error('[restoreAdjustment]', error);
    return sendError(res, 500, 'Error al restaurar la sesión');
  }
};
