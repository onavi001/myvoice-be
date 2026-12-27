import { Schema, model } from 'mongoose';

/** Un grupo sin errores nuevos en este tiempo se borra solo (índice TTL). */
export const CLIENT_ERROR_TTL_SECONDS = 30 * 24 * 60 * 60;
/** Tope de grupos distintos: cualquiera puede enviar informes, así no pueden llenar la base. */
export const CLIENT_ERROR_MAX_GROUPS = 500;

export const CLIENT_ERROR_SOURCES = ['render', 'error', 'promise'] as const;
export const CLIENT_ERROR_PLATFORMS = ['android', 'web'] as const;

export interface IClientError {
  /** Huella de fuente, plataforma, mensaje y primera línea del stack: identifica el grupo. */
  key: string;
  /** Sin correos, tokens ni números largos. */
  message: string;
  /** render: pantalla de error de React; error: error sin capturar; promise: promesa rechazada sin capturar. */
  source: (typeof CLIENT_ERROR_SOURCES)[number];
  /** Primeras líneas del stack, con solo el nombre del archivo (sin dominio, parámetros ni hash de compilación). */
  stack?: string;
  /** Última ruta donde pasó, sin parámetros y con los ids sustituidos por :id. */
  page: string;
  platform: (typeof CLIENT_ERROR_PLATFORMS)[number];
  /** Última versión de la app donde pasó. */
  appVersion?: string;
  count: number;
  firstSeen: Date;
  lastSeen: Date;
}

/**
 * Errores de la app en los dispositivos de los usuarios, agrupados. Sin usuario ni datos personales: solo sirven
 * para enterarse de que algo se rompe antes de que alguien se queje.
 */
const ClientErrorSchema = new Schema<IClientError>({
  key: { type: String, required: true, unique: true },
  message: { type: String, required: true },
  source: { type: String, enum: CLIENT_ERROR_SOURCES, required: true },
  stack: { type: String },
  page: { type: String, required: true },
  platform: { type: String, enum: CLIENT_ERROR_PLATFORMS, required: true },
  appVersion: { type: String },
  count: { type: Number, default: 0 },
  firstSeen: { type: Date, default: Date.now },
  lastSeen: { type: Date, default: Date.now, expires: CLIENT_ERROR_TTL_SECONDS },
});

export default model<IClientError>('ClientError', ClientErrorSchema);
