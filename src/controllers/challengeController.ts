import { Request, Response } from 'express';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { getChallenge, leaveChallenge, startChallenge } from '../services/challengeService';

// GET /api/challenge - Reto de 30 días del usuario (o null)
export const getMyChallenge = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    return sendSuccess(res, 200, 'Reto obtenido', { challenge: await getChallenge(userId) });
  } catch (error) {
    return sendError(res, 500, 'Error al obtener el reto');
  }
};

// POST /api/challenge/start - Apuntarse o volver a empezar
export const startMyChallenge = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    return sendSuccess(res, 200, 'Reto empezado', { challenge: await startChallenge(userId) });
  } catch (error) {
    return sendError(res, 500, 'No se pudo empezar el reto');
  }
};

// DELETE /api/challenge - Dejar el reto
export const leaveMyChallenge = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  try {
    await leaveChallenge(userId);
    return sendSuccess(res, 200, 'Reto abandonado', { challenge: null });
  } catch (error) {
    return sendError(res, 500, 'No se pudo dejar el reto');
  }
};
