import { Schema, model } from 'mongoose';

/** Un grupo sin informes nuevos en este tiempo se borra solo (índice TTL). */
export const CSP_REPORT_TTL_SECONDS = 30 * 24 * 60 * 60;
/** Tope de grupos distintos: cualquiera puede enviar informes, así no pueden llenar la base. */
export const CSP_REPORT_MAX_GROUPS = 500;

export interface ICspReport {
  /** `directiva|origen bloqueado|ruta`: identifica el grupo. */
  key: string;
  directive: string;
  /** Solo el origen (https://host) o una palabra como inline, eval o data. */
  blocked: string;
  /** Ruta de la página sin parámetros y con los ids sustituidos por :id. */
  page: string;
  count: number;
  firstSeen: Date;
  lastSeen: Date;
}

/**
 * Bloqueos que habría hecho la política CSP de la web (modo solo informe), agrupados. Sirven para ajustar la
 * política antes de activarla sin romper anuncios, videos o fuentes.
 */
const CspReportSchema = new Schema<ICspReport>({
  key: { type: String, required: true, unique: true },
  directive: { type: String, required: true },
  blocked: { type: String, required: true },
  page: { type: String, required: true },
  count: { type: Number, default: 0 },
  firstSeen: { type: Date, default: Date.now },
  lastSeen: { type: Date, default: Date.now, expires: CSP_REPORT_TTL_SECONDS },
});

export default model<ICspReport>('CspReport', CspReportSchema);
