import { Schema, Types, model } from 'mongoose';

/** Reto de 30 días: entrenar CHALLENGE_GOAL días distintos en CHALLENGE_DAYS días desde que te apuntas. */
export const CHALLENGE_DAYS = 30;
export const CHALLENGE_GOAL = 12;

export interface IChallengeEnrollment {
  userId: Types.ObjectId;
  /** Cuándo se apuntó (o reinició) el reto. El progreso lo calcula la app con su historial. */
  startedAt: Date;
}

/** Una por usuario: reiniciar el reto cambia la fecha. Colección propia para no tocar el validador de users. */
const ChallengeEnrollmentSchema = new Schema<IChallengeEnrollment>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  startedAt: { type: Date, required: true, index: true },
});

export default model<IChallengeEnrollment>('ChallengeEnrollment', ChallengeEnrollmentSchema);
