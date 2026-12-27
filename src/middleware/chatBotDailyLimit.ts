import type { NextFunction, Request, Response } from 'express';
import ChatBotUsage from '../models/ChatBotUsage';
import { isDuplicateKeyError } from '../models/pendingRequestIndexes';
import { sendError } from '../utils/apiResponse';

export const CHATBOT_MESSAGES_PER_DAY = 30;
const WINDOW_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Cuenta el mensaje si la cuenta no llegó al límite. Una sola actualización atómica: si la ventana de 24 horas
 * terminó empieza otra; si no, suma uno salvo que ya esté en el límite. Devuelve el contador después.
 */
async function countMessage(userId: string, now: Date) {
  const cutoff = new Date(now.getTime() - WINDOW_MS);
  const expired = { $or: [{ $eq: [{ $type: '$windowStart' }, 'missing'] }, { $lte: ['$windowStart', cutoff] }] };
  const count = { $ifNull: ['$count', 0] };
  return ChatBotUsage.findOneAndUpdate(
    { userId },
    [
      {
        $set: {
          lastBlocked: { $and: [{ $not: [expired] }, { $gte: [count, CHATBOT_MESSAGES_PER_DAY] }] },
          windowStart: { $cond: [expired, now, '$windowStart'] },
          count: {
            $cond: [expired, 1, { $cond: [{ $gte: [count, CHATBOT_MESSAGES_PER_DAY] }, count, { $add: [count, 1] }] }],
          },
        },
      },
    ],
    { upsert: true, new: true, updatePipeline: true }
  ).lean();
}

function retryMessage(windowStart: Date, now: Date): string {
  const hours = Math.ceil((windowStart.getTime() + WINDOW_MS - now.getTime()) / HOUR_MS);
  const when = hours <= 1 ? 'menos de una hora' : `${hours} horas`;
  return `Llegaste al límite de ${CHATBOT_MESSAGES_PER_DAY} mensajes al día con el asistente. Podrás volver a escribirle en ${when}.`;
}

/**
 * Tope de mensajes al chatbot por cuenta cada 24 horas (desde el primero). Cada mensaje es una llamada a la IA y el
 * cupo diario de Groq es de toda la app: sin esto una sola cuenta podía gastarlo. Se guarda en la base porque en
 * Vercel cada instancia tiene su propia memoria. Va después de `requireAuth`.
 */
export async function chatBotDailyLimit(req: Request, res: Response, next: NextFunction) {
  const userId = req.userId;
  if (!userId) return sendError(res, 401, 'No autenticado');
  const now = new Date();
  try {
    let usage;
    try {
      usage = await countMessage(userId, now);
    } catch (error) {
      // Dos primeros mensajes a la vez: los dos intentan crear el contador; el segundo repite sobre el ya creado.
      if (!isDuplicateKeyError(error)) throw error;
      usage = await countMessage(userId, now);
    }
    if (usage?.lastBlocked) {
      return res.status(429).json({
        message: retryMessage(usage.windowStart, now),
        data: null,
        error: 'CHATBOT_DAILY_LIMIT_EXCEEDED',
      });
    }
  } catch (error) {
    // Si la base falla, mejor dejar pasar el mensaje que dejar el chat sin servicio.
    console.error('[chatbot-limit] No se pudo contar el mensaje:', error);
  }
  return next();
}
