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
  /** Código del enlace para compartir (sin datos personales). Sin él la rutina no se puede ver por enlace. */
  shareCode?: string;
  /** Plan de inicio para principiantes (sin IA). Solo esas rutinas tienen etapa. */
  starterPlan?: boolean;
  /** Etapa de progresión del plan de inicio (1-3), la sube la app cuando el usuario acepta subir de nivel. */
  starterStage?: number;
  days: Types.ObjectId[] | IDay[];
  createdAt: Date;
  updatedAt: Date;
}

const RoutineSchema: Schema = new Schema<IRoutine>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  couchId: { type: Schema.Types.ObjectId, ref: 'User' },
  coachMessage: { type: String, maxlength: 500 },
  assignmentSeenAt: { type: Date },
  shareCode: { type: String },
  starterPlan: { type: Boolean },
  starterStage: { type: Number, min: 1, max: 3 },
  name: { type: String, required: true },
  days: [{ type: Schema.Types.ObjectId, ref: 'Day' }],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

RoutineSchema.index({ userId: 1 });
RoutineSchema.index({ couchId: 1 });
// Para comprobar a qué rutina pertenece un día al editarlo o borrarlo.
RoutineSchema.index({ days: 1 });
// Buscar por enlace compartido; solo las rutinas compartidas tienen código.
RoutineSchema.index({ shareCode: 1 }, { unique: true, sparse: true });

export default model<IRoutine>('Routine', RoutineSchema);
