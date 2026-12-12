import { NextFunction, Request, Response } from 'express';
import User from '../models/Users';
import { sendError } from '../utils/apiResponse';
import { isSessionVersionCurrent, verifySessionToken } from '../utils/sessionToken';

function extractToken(req: Request): string | null {
  return req.headers.authorization?.split(' ')[1] || null;
}

/**
 * Valida el JWT y que la sesión siga vigente: cambiar la contraseña sube `sessionVersion`
 * y cierra las sesiones emitidas antes. Cuesta una lectura por _id por petición.
 */
export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const token = extractToken(req);
  if (!token) return sendError(res, 401, 'No autenticado');

  const payload = verifySessionToken(token);
  if (!payload) return sendError(res, 401, 'Token inválido o expirado');

  try {
    const user = await User.findById(payload.userId).select('+sessionVersion').lean();
    if (!user) return sendError(res, 401, 'Usuario no encontrado');
    if (!isSessionVersionCurrent(payload, user.sessionVersion)) {
      return sendError(res, 401, 'La sesión se cerró. Inicia sesión de nuevo.');
    }
    req.userId = payload.userId;
    next();
  } catch (error) {
    next(error);
  }
};

export const requireRole =
  (...roles: Array<'admin' | 'coach' | 'user'>) =>
  async (req: Request, res: Response, next: NextFunction) => {
    if (!req.userId) return sendError(res, 401, 'No autenticado');
    try {
      const user = await User.findById(req.userId).select('role').lean();
      if (!user) return sendError(res, 401, 'Usuario no encontrado');
      if (!roles.includes(user.role as 'admin' | 'coach' | 'user')) {
        return sendError(res, 403, 'No autorizado');
      }
      req.userRole = user.role;
      next();
    } catch (error) {
      next(error);
    }
  };
