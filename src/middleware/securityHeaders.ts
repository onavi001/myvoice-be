import type { Express } from 'express';

/**
 * Cabeceras básicas para una API JSON: no anunciar Express (pista gratis para quien busca fallos conocidos), que el
 * navegador no adivine el tipo de una respuesta, que nadie meta la API o /api-docs en un iframe y que las peticiones
 * que salgan de /api-docs no lleven la URL de origen. Va antes de todas las rutas para cubrir también los errores.
 */
export function applySecurityHeaders(app: Express): void {
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
}
