import { Schema, model, Model, Types } from 'mongoose';
import { IExercise } from './Exercise';

/** Cómo estaba un ejercicio antes de ajustar la sesión de hoy. */
export interface IAdjustmentOriginal {
  exerciseId: Types.ObjectId;
  name: string;
  muscleGroup: string[];
  sets: number;
  reps: number;
  repsUnit: 'count' | 'seconds';
  weight: number;
  weightUnit: 'kg' | 'lb';
  rest: string;
  tips: string[];
  notes?: string;
  videos: Types.ObjectId[];
}

/** Ajuste de la sesión de hoy: se deshace solo al pasar `expiresAt` o con "volver a la original". */
export interface IDayAdjustment {
  summary: string;
  appliedAt: Date;
  expiresAt: Date;
  originals: IAdjustmentOriginal[];
}

export interface IDay {
  _id: Types.ObjectId;
  dayName: string;
  musclesWorked: string[];
  warmupOptions: string[];
  explanation: string;
  exercises: Types.ObjectId[] | IExercise[];
  adjustment?: IDayAdjustment | null;
}

const AdjustmentOriginalSchema = new Schema<IAdjustmentOriginal>(
  {
    exerciseId: { type: Schema.Types.ObjectId, ref: 'Exercise', required: true },
    name: { type: String, required: true },
    muscleGroup: [String],
    sets: Number,
    reps: Number,
    repsUnit: { type: String, enum: ['count', 'seconds'] },
    weight: Number,
    weightUnit: { type: String, enum: ['kg', 'lb'] },
    rest: String,
    tips: [String],
    notes: String,
    videos: [{ type: Schema.Types.ObjectId, ref: 'Video' }],
  },
  { _id: false }
);

const DayAdjustmentSchema = new Schema<IDayAdjustment>(
  {
    summary: { type: String, default: '' },
    appliedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    originals: [AdjustmentOriginalSchema],
  },
  { _id: false }
);

const DaySchema: Schema = new Schema<IDay>({
  dayName: { type: String, required: true },
  musclesWorked: [String],
  warmupOptions: [String],
  explanation: String,
  exercises: [{ type: Schema.Types.ObjectId, ref: 'Exercise' }],
  adjustment: { type: DayAdjustmentSchema, default: undefined },
});

// Para comprobar a qué día pertenece un ejercicio al editarlo o borrarlo.
DaySchema.index({ exercises: 1 });
// Para deshacer los ajustes vencidos sin recorrer todos los días.
DaySchema.index({ 'adjustment.expiresAt': 1 }, { sparse: true });

export default model<IDay>('Day', DaySchema);
