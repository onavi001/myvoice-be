import type { Request } from 'express';
import { rateLimit } from 'express-rate-limit';

export const PASSWORD_ATTEMPTS_MAX = 10;
const PASSWORD_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000;

/** Peticiones del perfil que comprueban la contraseña actual: cambiar contraseña o correo, o borrar la cuenta. */
const checksPassword = (req: Request) =>
  req.method === 'DELETE' || (req.method === 'PUT' && Boolean(req.body?.oldPassword));

/**
 * Límite por cuenta (no por IP) de contraseñas fallidas en el perfil. Quien tenga una sesión ajena no puede ir
 * probando contraseñas para cambiar el correo y quedarse con la cuenta. Solo cuentan las respuestas con error,
 * así que un uso normal nunca lo alcanza. Va después de `requireAuth`.
 */
export const passwordAttemptLimiter = rateLimit({
  windowMs: PASSWORD_ATTEMPTS_WINDOW_MS,
  limit: PASSWORD_ATTEMPTS_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: (req) => !checksPassword(req),
  keyGenerator: (req) => `user:${req.userId}`,
  message: {
    message: 'Demasiados intentos con la contraseña. Espera unos minutos e inténtalo de nuevo.',
    data: null,
    error: 'PASSWORD_ATTEMPTS_EXCEEDED',
  },
});
