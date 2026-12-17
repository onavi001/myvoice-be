import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { getProfileService, updateProfileService } from '../services/profileService';
import { getTrainingProfileService, upsertTrainingProfileService } from '../services/trainingProfileService';
import { getAiUsageSummary } from '../services/aiQuotaService';
import { passwordIssueMessage } from '../validators/authValidators';
import { deleteAccountSchema, updateProfileSchema } from '../validators/profileValidators';
import { deleteAccountService } from '../services/accountService';
import { limitIssueMessage } from '../validators/limits';

// Obtener perfil de usuario autenticado
export const getProfile = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const result = await getProfileService(userId);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Perfil obtenido correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al obtener perfil');
  }
};

// Actualizar perfil de usuario autenticado
export const updateProfile = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      const message =
        passwordIssueMessage(parsed.error.issues) ??
        limitIssueMessage(parsed.error.issues) ??
        'Datos de perfil inválidos';
      return sendError(res, 400, message, parsed.error.issues);
    }
    const result = await updateProfileService(userId, parsed.data);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Perfil actualizado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al actualizar perfil');
  }
};

// Borrar la cuenta del usuario autenticado y todos sus datos
export const deleteAccount = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const parsed = deleteAccountSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, parsed.error.issues[0]?.message ?? 'Escribe tu contraseña para confirmar');
    }
    const result = await deleteAccountService(userId, parsed.data.password);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Cuenta borrada', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al borrar la cuenta');
  }
};

export const getTrainingProfile = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const result = await getTrainingProfileService(userId);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Perfil de entrenamiento obtenido', result.data);
  } catch {
    return sendError(res, 500, 'Error al obtener perfil de entrenamiento');
  }
};

export const updateTrainingProfile = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const result = await upsertTrainingProfileService(userId, req.body);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Perfil de entrenamiento guardado', result.data);
  } catch {
    return sendError(res, 500, 'Error al guardar perfil de entrenamiento');
  }
};

export const getAiUsage = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    return sendSuccess(res, 200, 'Uso de IA del mes', await getAiUsageSummary(userId));
  } catch {
    return sendError(res, 500, 'Error al obtener el uso de IA');
  }
};
