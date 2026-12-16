import { Schema, model } from 'mongoose';

/** Cuánto se guarda una búsqueda de YouTube: los videos de técnica de un ejercicio casi no cambian. */
export const VIDEO_SEARCH_CACHE_SECONDS = 30 * 24 * 60 * 60;

export interface IVideoSearchCache {
  /** Búsqueda normalizada (minúsculas, espacios simples). */
  query: string;
  urls: string[];
  createdAt: Date;
}

/**
 * Resultados de búsquedas de YouTube ya hechas. Cada búsqueda gasta 100 de las 10 000 unidades diarias de la
 * API (unas 100 búsquedas al día para todos los usuarios), y la mayoría se repiten: mismos ejercicios.
 */
const VideoSearchCacheSchema = new Schema<IVideoSearchCache>({
  query: { type: String, required: true, unique: true },
  urls: { type: [String], default: [] },
  // MongoDB borra el documento cuando caduca (índice TTL).
  createdAt: { type: Date, default: Date.now, expires: VIDEO_SEARCH_CACHE_SECONDS },
});

export default model<IVideoSearchCache>('VideoSearchCache', VideoSearchCacheSchema);
