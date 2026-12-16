import { Request, Response, NextFunction } from 'express';

/** Errores de body-parser (express.json) que se explican al cliente sin el detalle técnico del parser. */
const BODY_ERROR_MESSAGES: Record<string, string> = {
  'entity.parse.failed': 'El cuerpo de la solicitud no es un JSON válido',
  'entity.too.large': 'La solicitud es demasiado grande',
};

type HttpError = { status?: unknown; type?: unknown; message?: unknown; details?: unknown };

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  console.error(err);
  const error = (err ?? {}) as HttpError;
  const status = typeof error.status === 'number' ? error.status : 500;
  const bodyMessage = typeof error.type === 'string' ? BODY_ERROR_MESSAGES[error.type] : undefined;
  const message =
    bodyMessage ?? (typeof error.message === 'string' && status < 500 ? error.message : 'Error interno del servidor');
  const includeDetails = process.env.NODE_ENV !== 'production' && !bodyMessage;

  res.status(status).json({
    message,
    data: null,
    error: includeDetails ? (error.details ?? null) : null,
  });
}

/** Rutas de la API que no existen: JSON como el resto de respuestas, no la página HTML de Express. */
export function apiNotFound(req: Request, res: Response) {
  res.status(404).json({ message: 'Ruta no encontrada', data: null, error: null });
}
