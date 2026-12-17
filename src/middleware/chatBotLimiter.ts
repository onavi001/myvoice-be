import { rateLimit } from 'express-rate-limit';

export const CHATBOT_MESSAGES_PER_HOUR = 40;

/**
 * Límite por cuenta de mensajes al chatbot. Cada mensaje es una llamada a la IA y el chatbot no tiene cuota
 * mensual; sin esto, una cuenta (o un script con su sesión) podía gastar la IA sin freno. Una conversación normal
 * no se acerca al límite. Va después de `requireAuth`.
 */
export const chatBotLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: CHATBOT_MESSAGES_PER_HOUR,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.userId}`,
  message: {
    message: 'Has enviado muchos mensajes al asistente. Espera un rato e inténtalo de nuevo.',
    data: null,
    error: 'CHATBOT_RATE_LIMIT_EXCEEDED',
  },
});
