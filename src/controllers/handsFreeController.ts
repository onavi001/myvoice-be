import { Request, Response } from 'express';
import { sendError } from '../utils/apiResponse';
import { recordHandsFreeEvent } from '../services/handsFreeStatsService';
import { handsFreeEventSchema } from '../validators/handsFreeValidators';

// POST /api/hands-free/events - Conteos del modo manos libres (aviso mostrado, sesión empezada, sesión terminada)
export const postHandsFreeEvent = async (req: Request, res: Response) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const parsed = handsFreeEventSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'Evento inválido');
  try {
    await recordHandsFreeEvent(userId, parsed.data);
  } catch (error) {
    // Es solo medición: si falla, la app no tiene nada que hacer.
    console.error('[hands-free] record error:', error);
  }
  return res.status(204).end();
};
