import { NextFunction, Request, Response } from 'express';
import User from '../models/Users';
import { sendError } from '../utils/apiResponse';
import { verifySessionToken } from '../utils/sessionToken';

function extractToken(req: Request): string | null {
  return req.headers.authorization?.split(' ')[1] || null;
}

export const requireAuth = (req: Request, res: Response, next: NextFunction) => {
  const token = extractToken(req);
  if (!token) return sendError(res, 401, 'No autenticado');

  const payload = verifySessionToken(token);
  if (!payload) return sendError(res, 401, 'Token inválido o expirado');

  req.userId = payload.userId;
  next();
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
