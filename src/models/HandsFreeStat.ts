import { Schema, model, models, type Model } from 'mongoose';

/** Los contadores de más de 180 días se borran solos (índice TTL). */
export const HANDS_FREE_STAT_TTL_SECONDS = 180 * 24 * 60 * 60;

export const HANDS_FREE_COMMANDS = ['done', 'next', 'previous', 'repeat', 'moreTime'] as const;
export type HandsFreeCommandName = (typeof HANDS_FREE_COMMANDS)[number];

export interface IHandsFreeStat {
  /** Día UTC (medianoche). */
  day: Date;
  /** Veces que se mostró el aviso de la primera vez. */
  tipShown: number;
  /** Veces que alguien activó el modo manos libres. */
  sessions: number;
  /** De esas, las que se activaron con «Probar ahora» del aviso. */
  fromTip: number;
  commands: Record<HandsFreeCommandName, number>;
  /** Frases cortas que el reconocedor oyó pero no eran un comando. */
  unrecognized: number;
  /** Sesiones que terminaron porque no había permiso de micrófono. */
  permissionDenied: number;
  /** Sesiones que terminaron porque el reconocimiento de voz no estaba disponible o falló seguido. */
  unavailable: number;
}

const commandFields = Object.fromEntries(
  HANDS_FREE_COMMANDS.map((name) => [name, { type: Number, default: 0, min: 0 }])
);

/**
 * Uso del modo manos libres de toda la app por día: solo conteos, nunca lo que dijo nadie. Sirve para saber si la
 * función se usa y si los comandos se entienden.
 */
const HandsFreeStatSchema = new Schema<IHandsFreeStat>({
  day: { type: Date, required: true, unique: true, expires: HANDS_FREE_STAT_TTL_SECONDS },
  tipShown: { type: Number, default: 0, min: 0 },
  sessions: { type: Number, default: 0, min: 0 },
  fromTip: { type: Number, default: 0, min: 0 },
  commands: { type: new Schema(commandFields, { _id: false }), default: () => ({}) },
  unrecognized: { type: Number, default: 0, min: 0 },
  permissionDenied: { type: Number, default: 0, min: 0 },
  unavailable: { type: Number, default: 0, min: 0 },
});

export default (models.HandsFreeStat as Model<IHandsFreeStat> | undefined) ??
  model<IHandsFreeStat>('HandsFreeStat', HandsFreeStatSchema);
