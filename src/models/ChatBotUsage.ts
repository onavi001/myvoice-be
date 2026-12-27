import { Schema, model, Types } from 'mongoose';

/** Un contador sin mensajes en 2 días ya no sirve (su ventana de 24 horas terminó): se borra solo (índice TTL). */
export const CHATBOT_USAGE_TTL_SECONDS = 2 * 24 * 60 * 60;

export interface IChatBotUsage {
  userId: Types.ObjectId;
  /** Primer mensaje de la ventana de 24 horas en curso. */
  windowStart: Date;
  /** Mensajes en esa ventana. */
  count: number;
  /** Si el último mensaje se rechazó por llegar al límite. */
  lastBlocked?: boolean;
}

/** Mensajes al chatbot por cuenta en las últimas 24 horas. Colección propia: las de producción tienen validadores. */
const ChatBotUsageSchema = new Schema<IChatBotUsage>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  windowStart: { type: Date, required: true, expires: CHATBOT_USAGE_TTL_SECONDS },
  count: { type: Number, default: 0, min: 0 },
  lastBlocked: { type: Boolean },
});

export default model<IChatBotUsage>('ChatBotUsage', ChatBotUsageSchema);
