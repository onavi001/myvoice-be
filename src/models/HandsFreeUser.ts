import { Schema, Types, model, models, type Model } from 'mongoose';

export interface IHandsFreeUser {
  userId: Types.ObjectId;
  firstUsedAt: Date;
  lastUsedAt: Date;
  sessions: number;
}

/**
 * Quién activó el modo manos libres alguna vez y cuántas veces, para saber si la gente vuelve a usarlo. Se borra con
 * la cuenta.
 */
const HandsFreeUserSchema = new Schema<IHandsFreeUser>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  firstUsedAt: { type: Date, required: true },
  lastUsedAt: { type: Date, required: true, index: true },
  sessions: { type: Number, default: 0, min: 0 },
});

export default (models.HandsFreeUser as Model<IHandsFreeUser> | undefined) ??
  model<IHandsFreeUser>('HandsFreeUser', HandsFreeUserSchema);
