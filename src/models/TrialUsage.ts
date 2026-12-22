import { Schema, model } from 'mongoose';

/**
 * Rutinas generadas sin cuenta por día UTC. `key` es un HMAC de la IP (nunca la IP tal cual) o 'global'.
 * Los documentos se borran solos a los 3 días.
 */
export interface ITrialUsage {
  key: string;
  /** Día UTC en formato YYYY-MM-DD. */
  day: string;
  count: number;
  createdAt: Date;
}

const TrialUsageSchema = new Schema<ITrialUsage>({
  key: { type: String, required: true },
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  count: { type: Number, default: 0, min: 0 },
  createdAt: { type: Date, default: Date.now, expires: 3 * 24 * 60 * 60 },
});

TrialUsageSchema.index({ key: 1, day: 1 }, { unique: true });

export default model<ITrialUsage>('TrialUsage', TrialUsageSchema);
