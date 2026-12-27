import { Schema, model, models, type Model } from 'mongoose';

/** Los contadores de más de 90 días se borran solos (índice TTL). */
export const AI_CALL_STAT_TTL_SECONDS = 90 * 24 * 60 * 60;

export const AI_CALL_STAT_SCOPES = ['model', 'request'] as const;
export type AiCallStatScope = (typeof AI_CALL_STAT_SCOPES)[number];

export interface IAiCallStat {
  /** Día UTC (medianoche). */
  day: Date;
  /** model: llamadas a un modelo de Groq; request: peticiones de la app (texto o visión), con o sin respuesta. */
  scope: AiCallStatScope;
  /** Nombre del modelo, o `text` / `vision` para las peticiones. */
  name: string;
  calls: number;
  /** Respuestas con contenido (en `request`: la petición tuvo respuesta de algún modelo). */
  ok: number;
  /** 429: el modelo agotó su cupo. */
  rateLimited: number;
  /** 404: Groq ya no ofrece el modelo. */
  notFound: number;
  /** Otros errores, tiempo agotado o respuesta vacía (en `request`: ningún modelo respondió y se usó el respaldo). */
  failed: number;
  /** Cupo diario de peticiones del modelo y lo que quedaba en la última llamada, según las cabeceras de Groq. */
  limitRequests?: number;
  remainingRequests?: number;
  remainingAt?: Date;
}

/**
 * Uso de la IA de toda la app por día, sin datos de usuarios: sirve para saber si el plan gratis de Groq alcanza y
 * para enterarse cuando la IA deja de responder. Colección propia porque las de producción tienen validadores.
 */
const AiCallStatSchema = new Schema<IAiCallStat>({
  day: { type: Date, required: true, expires: AI_CALL_STAT_TTL_SECONDS },
  scope: { type: String, enum: AI_CALL_STAT_SCOPES, required: true },
  name: { type: String, required: true, maxlength: 120 },
  calls: { type: Number, default: 0, min: 0 },
  ok: { type: Number, default: 0, min: 0 },
  rateLimited: { type: Number, default: 0, min: 0 },
  notFound: { type: Number, default: 0, min: 0 },
  failed: { type: Number, default: 0, min: 0 },
  limitRequests: { type: Number, min: 0 },
  remainingRequests: { type: Number, min: 0 },
  remainingAt: { type: Date },
});

AiCallStatSchema.index({ day: 1, scope: 1, name: 1 }, { unique: true });

// groqService lo importa y algunos tests recargan los módulos: reutilizar el modelo ya compilado.
export default (models.AiCallStat as Model<IAiCallStat> | undefined) ??
  model<IAiCallStat>('AiCallStat', AiCallStatSchema);
