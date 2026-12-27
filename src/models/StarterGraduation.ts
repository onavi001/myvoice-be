import { Schema, Types, model } from 'mongoose';

export const GRADUATION_MODES = ['standard', 'ai'] as const;
export type GraduationMode = (typeof GRADUATION_MODES)[number];

export interface IStarterGraduation {
  userId: Types.ObjectId;
  /** El plan de inicio del que se gradúa (uno por plan). */
  starterRoutineId: Types.ObjectId;
  /** standard: plan intermedio al instante; ai: eligió personalizarlo con la IA. */
  mode: GraduationMode;
  createdAt: Date;
}

/** Graduaciones del plan de inicio. Colección propia para no tocar el validador de routines. */
const StarterGraduationSchema = new Schema<IStarterGraduation>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  starterRoutineId: { type: Schema.Types.ObjectId, ref: 'Routine', required: true, unique: true },
  mode: { type: String, enum: GRADUATION_MODES, required: true },
  createdAt: { type: Date, default: Date.now },
});

export default model<IStarterGraduation>('StarterGraduation', StarterGraduationSchema);
