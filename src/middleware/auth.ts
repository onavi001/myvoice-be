import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/Users';
import { JWT_SECRET } from '../config';
import { sendError } from '../utils/apiResponse';

type JwtPayload = {
  userId: string;
  email: string;
};

function extractToken(req: Request): string | null {
  return req.headers.authorization?.split(' ')[1] || null;
}

export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const token = extractToken(req);
  if (!token) return sendError(res, 401, 'No autenticado');

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    req.userId = decoded.userId;
    next();
  } catch {
    return sendError(res, 401, 'Token inválido o expirado');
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
