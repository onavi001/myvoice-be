import { Schema, model, Document, Types } from 'mongoose';
import type { AiFeature } from '../config/aiLimits';

/** Uso mensual de funciones de IA por usuario (un documento por usuario y mes UTC). */
export interface IAiUsage extends Document {
  userId: Types.ObjectId;
  /** Mes UTC en formato YYYY-MM. */
  month: string;
  counts: Partial<Record<AiFeature, number>>;
}

const AiUsageSchema = new Schema<IAiUsage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    counts: {
      aiGenerate: { type: Number, default: 0, min: 0 },
      aiImport: { type: Number, default: 0, min: 0 },
      aiRegenerateExercise: { type: Number, default: 0, min: 0 },
      aiAdjustSession: { type: Number, default: 0, min: 0 },
    },
  },
  { timestamps: true }
);

AiUsageSchema.index({ userId: 1, month: 1 }, { unique: true });

export default model<IAiUsage>('AiUsage', AiUsageSchema);
