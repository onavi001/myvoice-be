import { NextFunction, Request, Response } from 'express';
import { aiQuotaExceededMessage, type AiFeature } from '../config/aiLimits';
import { currentUsageMonth, isAiQuotaExempt, refundAiQuota, reserveAiQuota } from '../services/aiQuotaService';
import { sendError } from '../utils/apiResponse';

/**
 * Aplica el límite mensual del plan gratis a un endpoint de IA. Reserva antes del handler y
 * devuelve la unidad si la respuesta termina en error, así solo cuentan las generaciones exitosas.
 * Responde 429 con error 'AI_QUOTA_EXCEEDED' y el mismo mensaje que muestra la app.
 */
export const requireAiQuota = (feature: AiFeature) => async (req: Request, res: Response, next: NextFunction) => {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');

  try {
    if (await isAiQuotaExempt(userId)) return next();

    const month = currentUsageMonth();
    const reservation = await reserveAiQuota(userId, feature, month);
    if (!reservation.ok) {
      return sendError(res, 429, aiQuotaExceededMessage(feature), 'AI_QUOTA_EXCEEDED');
    }

    res.on('finish', () => {
      if (res.statusCode >= 400) {
        refundAiQuota(userId, feature, month).catch((error) =>
          console.error('[aiQuota] No se pudo devolver la cuota:', error)
        );
      }
    });
    next();
  } catch (error) {
    next(error);
  }
};
