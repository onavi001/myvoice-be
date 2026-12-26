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

    // Se devuelve si la respuesta es un error o si la app cortó la conexión antes de recibirla (por ejemplo,
    // porque dejó de esperar): en ese caso el usuario no obtuvo la rutina. 'close' llega también tras 'finish'.
    let refunded = false;
    const refund = () => {
      if (refunded) return;
      refunded = true;
      refundAiQuota(userId, feature, month).catch((error) =>
        console.error('[aiQuota] No se pudo devolver la cuota:', error)
      );
    };
    // Para la ruta que al final no usa la IA (plan de inicio): devuelve la unidad aunque responda bien.
    res.locals.refundAiQuota = refund;
    res.on('finish', () => {
      if (res.statusCode >= 400) refund();
    });
    res.on('close', () => {
      if (!res.writableFinished) refund();
    });
    next();
  } catch (error) {
    next(error);
  }
};
