import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { MONGO_URI } from '../config';
import { ensurePendingRequestIndexes } from '../models/pendingRequestIndexes';

let connecting: Promise<boolean> | null = null;

/**
 * Abre la conexión (una sola vez por instancia). Si falla no apaga el proceso: antes hacía process.exit(1) y, en
 * Vercel, la petición que llegaba en ese arranque recibía un 500 FUNCTION_INVOCATION_FAILED. Ahora devuelve false y
 * la siguiente llamada vuelve a intentarlo.
 */
export function connectDB(): Promise<boolean> {
  if (!MONGO_URI) throw new Error('Please define the MONGO_URI environment variable');
  if (connecting) return connecting;
  connecting = (async () => {
    try {
      // Cada instancia de Vercel abre su propio pool: con el de 100 por defecto, un pico con muchas instancias
      // podría pasar el límite de conexiones de Atlas. serverSelectionTimeoutMS falla antes que el timeout de Vercel.
      await mongoose.connect(MONGO_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 });
      console.log('MongoDB connected');
      // No bloquea el arranque y nunca falla (ver models/pendingRequestIndexes).
      void ensurePendingRequestIndexes();
      return true;
    } catch (error) {
      console.error('MongoDB connection error:', error);
      connecting = null;
      return false;
    }
  })();
  return connecting;
}

/** Antes de las rutas que usan la base: espera la conexión o responde 503 (sin romper la función). */
export async function requireDb(_req: Request, res: Response, next: NextFunction) {
  if (mongoose.connection.readyState === 1) return next();
  if (await connectDB()) return next();
  return res.status(503).json({
    message: 'El servicio no está disponible en este momento. Inténtalo de nuevo en unos segundos.',
    data: null,
    error: 'DB_UNAVAILABLE',
  });
}

/** Solo para tests. */
export function resetConnectionForTests() {
  connecting = null;
}
