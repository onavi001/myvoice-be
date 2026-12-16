import { Schema, model, Model, Types } from 'mongoose';
import { IDay } from './Day';

export interface IRoutine {
  userId: Types.ObjectId;
  name: string;
  /**
   * Coach que asignó la rutina. El nombre es un typo histórico de `coachId`: se mantiene
   * porque está en la base de datos y en el contrato de la API que usan las apps publicadas.
   */
  couchId?: Types.ObjectId;
  coachMessage?: string;
  assignmentSeenAt?: Date;
  days: Types.ObjectId[] | IDay[];
  createdAt: Date;
  updatedAt: Date;
}

const RoutineSchema: Schema = new Schema<IRoutine>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  couchId: { type: Schema.Types.ObjectId, ref: 'User' },
  coachMessage: { type: String, maxlength: 500 },
  assignmentSeenAt: { type: Date },
  name: { type: String, required: true },
  days: [{ type: Schema.Types.ObjectId, ref: 'Day' }],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

RoutineSchema.index({ userId: 1 });
RoutineSchema.index({ couchId: 1 });
// Para comprobar a qué rutina pertenece un día al editarlo o borrarlo.
RoutineSchema.index({ days: 1 });

export default model<IRoutine>('Routine', RoutineSchema);
