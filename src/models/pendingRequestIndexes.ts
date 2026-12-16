import type { Model } from 'mongoose';
import AdminCoachRequest from './AdminCoachRequest';
import CoachRequest from './CoachRequest';

const PENDING_INDEX = {
  keys: { userId: 1 },
  options: { name: 'unique_pending_per_user', unique: true, partialFilterExpression: { status: 'pending' } },
} as const;

/**
 * Una sola solicitud pendiente por usuario: los servicios lo comprueban antes de crear, pero dos peticiones a la vez
 * pasaban las dos la comprobación. No va en el esquema a propósito: si la base ya tuviera duplicados, Mongoose
 * fallaría al crear el índice al arrancar. Aquí el fallo solo se registra y todo sigue como antes de este índice.
 */
export async function ensurePendingRequestIndexes(): Promise<void> {
  const models: Array<[string, Model<unknown>]> = [
    ['CoachRequest', CoachRequest as unknown as Model<unknown>],
    ['AdminCoachRequest', AdminCoachRequest as unknown as Model<unknown>],
  ];
  for (const [name, model] of models) {
    try {
      await model.collection.createIndex(PENDING_INDEX.keys, PENDING_INDEX.options);
    } catch (error) {
      console.error(`[${name}] No se pudo crear el índice de solicitud pendiente única:`, error);
    }
  }
}

/** Error de MongoDB al chocar con un índice único. */
export const isDuplicateKeyError = (error: unknown) => (error as { code?: number } | null)?.code === 11000;
