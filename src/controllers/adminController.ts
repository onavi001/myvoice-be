import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { isObjectIdString } from '../utils/objectId';
import {
  approveCoachRequestService,
  createCoachRequestService,
  getUserCoachRequestService,
  listCoachRequestsService,
  listUsersService,
  rejectCoachRequestService,
  updateUserService,
} from '../services/adminService';
import { getGrowthFunnel, GROWTH_MAX_WEEKS } from '../services/growthService';
import { getHandsFreeReport, HANDS_FREE_DEFAULT_DAYS, HANDS_FREE_MAX_DAYS } from '../services/handsFreeStatsService';
import { deleteClientError, listClientErrors } from '../services/clientErrorService';
import { getAiUsageReport } from '../services/aiCallStatsService';

/** Días que se pueden pedir del uso de la IA (los contadores se guardan 90). */
export const AI_USAGE_MAX_DAYS = 90;
const AI_USAGE_DEFAULT_DAYS = 14;

// GET /api/admin/users - Listar usuarios (solo admin)
export const listUsers = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const result = await listUsersService(userId);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Usuarios obtenidos correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al obtener usuarios');
  }
};

export const updateUser = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { id } = req.params;
  if (!isObjectIdString(id)) return sendError(res, 400, 'ID de usuario inválido');
  try {
    const result = await updateUserService(userId, id, req.body);
    if (!result.ok) return sendError(res, result.status, result.message, result.details);
    return sendSuccess(res, 200, 'Usuario actualizado correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al actualizar usuario');
  }
};

// GET /api/admin/user - Solicitud de coach del usuario autenticado
export const getUserCoachRequest = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const result = await getUserCoachRequestService(userId);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Solicitud obtenida correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al obtener solicitud');
  }
};

// GET /api/admin/coach-requests - Listar solicitudes de coach a admin
export const listCoachRequests = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const result = await listCoachRequestsService(userId);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Solicitudes obtenidas correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al obtener solicitudes');
  }
};

// POST /api/admin/coach-requests - Crear solicitud para ser coach
export const createCoachRequest = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) return sendError(res, 400, 'El mensaje es obligatorio');
    if (message.length > 500) return sendError(res, 400, 'El mensaje no puede exceder 500 caracteres');
    const result = await createCoachRequestService(userId, message);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 201, 'Solicitud creada correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al crear solicitud');
  }
};

// POST /api/admin/coach-requests/:requestId/approve - Aprobar solicitud de coach
export const approveCoachRequest = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { requestId } = req.params;
  if (!isObjectIdString(requestId)) return sendError(res, 400, 'ID de solicitud inválido');
  try {
    const result = await approveCoachRequestService(userId, requestId);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Solicitud aprobada correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al aprobar solicitud');
  }
};

// POST /api/admin/coach-requests/:requestId/reject - Rechazar solicitud de coach
export const rejectCoachRequest = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const { requestId } = req.params;
  if (!isObjectIdString(requestId)) return sendError(res, 400, 'ID de solicitud inválido');
  try {
    const result = await rejectCoachRequestService(userId, requestId);
    if (!result.ok) return sendError(res, result.status, result.message);
    return sendSuccess(res, 200, 'Solicitud rechazada correctamente', result.data);
  } catch (error) {
    return sendError(res, 500, 'Error al rechazar solicitud');
  }
};

// GET /api/admin/growth?weeks=8 - Embudo de usuarios nuevos por semana (solo admin)
export const getGrowth = async (req: Request, res: Response) => {
  const raw = req.query.weeks;
  const weeks = raw === undefined ? 8 : Number(raw);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > GROWTH_MAX_WEEKS) {
    return sendError(res, 400, `weeks debe ser un entero entre 1 y ${GROWTH_MAX_WEEKS}`);
  }
  try {
    const data = await getGrowthFunnel(weeks);
    return sendSuccess(res, 200, 'Embudo obtenido correctamente', data);
  } catch (error) {
    return sendError(res, 500, 'Error al obtener el embudo');
  }
};

// GET /api/admin/client-errors - Errores de la app en los dispositivos, los más recientes primero (solo admin)
export const getClientErrors = async (_req: Request, res: Response) => {
  try {
    const errors = await listClientErrors();
    return sendSuccess(res, 200, 'Errores obtenidos correctamente', { errors });
  } catch (error) {
    return sendError(res, 500, 'Error al obtener los errores de la app');
  }
};

// DELETE /api/admin/client-errors/:id - Marcar como resuelto (si vuelve a pasar, aparece como nuevo)
export const resolveClientError = async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!isObjectIdString(id)) return sendError(res, 400, 'Id inválido');
  try {
    const deleted = await deleteClientError(id);
    if (!deleted) return sendError(res, 404, 'Error no encontrado');
    return sendSuccess(res, 200, 'Error marcado como resuelto', null);
  } catch (error) {
    return sendError(res, 500, 'Error al marcar como resuelto');
  }
};

// GET /api/admin/ai-usage?days=14 - Uso de la IA por día y modelo, con el cupo de Groq (solo admin)
export const getAiUsage = async (req: Request, res: Response) => {
  const raw = req.query.days;
  let days = AI_USAGE_DEFAULT_DAYS;
  if (raw !== undefined) {
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return sendError(res, 400, 'days inválido');
    days = Number(raw);
    if (days < 1 || days > AI_USAGE_MAX_DAYS) return sendError(res, 400, 'days inválido');
  }
  try {
    return sendSuccess(res, 200, 'Uso de la IA', await getAiUsageReport(days));
  } catch (error) {
    console.error('[admin] AI usage error:', error);
    return sendError(res, 500, 'Error al obtener el uso de la IA');
  }
};

// GET /api/admin/hands-free?days=30 - Uso del modo manos libres por día y personas que lo usan (solo admin)
export const getHandsFreeUsage = async (req: Request, res: Response) => {
  const raw = req.query.days;
  let days = HANDS_FREE_DEFAULT_DAYS;
  if (raw !== undefined) {
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return sendError(res, 400, 'days inválido');
    days = Number(raw);
    if (days < 1 || days > HANDS_FREE_MAX_DAYS) return sendError(res, 400, 'days inválido');
  }
  try {
    return sendSuccess(res, 200, 'Uso del modo manos libres', await getHandsFreeReport(days));
  } catch (error) {
    console.error('[admin] hands-free usage error:', error);
    return sendError(res, 500, 'Error al obtener el uso del modo manos libres');
  }
};
