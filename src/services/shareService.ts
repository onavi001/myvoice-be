import crypto from 'crypto';
import { Types } from 'mongoose';
import Routine from '../models/Routine';
import type { ServiceError, ServiceResult } from './serviceResult';

export const SHARE_CODE_PATTERN = /^[A-Za-z0-9_-]{12}$/;

const newShareCode = () => crypto.randomBytes(9).toString('base64url');

const NOT_FOUND: ServiceError = { ok: false, status: 404, message: 'Rutina no encontrada' };
const NOT_OWNER: ServiceError = { ok: false, status: 403, message: 'Solo puedes compartir tus propias rutinas' };

/** null si la rutina es de `userId`; si no, el error que corresponde responder. */
async function ownershipError(userId: string, routineId: string): Promise<ServiceError | null> {
  if (!Types.ObjectId.isValid(routineId)) return NOT_FOUND;
  const routine = await Routine.findById(routineId).select('userId').lean();
  if (!routine) return NOT_FOUND;
  return routine.userId.toString() === userId ? null : NOT_OWNER;
}

/** Devuelve el código del enlace, creándolo la primera vez (el mismo enlace sirve siempre). */
export async function shareRoutine(userId: string, routineId: string): Promise<ServiceResult<{ shareCode: string }>> {
  const problem = await ownershipError(userId, routineId);
  if (problem) return problem;
  const existing = await Routine.findById(routineId).select('shareCode').lean();
  if (existing?.shareCode) return { ok: true, data: { shareCode: existing.shareCode } };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const shareCode = newShareCode();
    try {
      const updated = await Routine.findOneAndUpdate(
        { _id: routineId, shareCode: { $exists: false } },
        { $set: { shareCode } },
        { new: true }
      ).select('shareCode');
      // Si otra petición lo creó a la vez, se devuelve el suyo.
      const current = updated ?? (await Routine.findById(routineId).select('shareCode'));
      if (current?.shareCode) return { ok: true, data: { shareCode: current.shareCode } };
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;
    }
  }
  return { ok: false, status: 500, message: 'No se pudo crear el enlace' };
}

/** Deja de compartir: el enlace anterior deja de funcionar. */
export async function unshareRoutine(userId: string, routineId: string): Promise<ServiceResult<{ shared: false }>> {
  const problem = await ownershipError(userId, routineId);
  if (problem) return problem;
  await Routine.updateOne({ _id: routineId }, { $unset: { shareCode: 1 } });
  return { ok: true, data: { shared: false } };
}

type SharedExercise = {
  name: string;
  muscleGroup: string[];
  sets: number;
  reps: number;
  repsUnit: 'count' | 'seconds';
  rest: string;
  tips: string[];
  circuitId?: string;
};

export type SharedRoutine = {
  name: string;
  days: {
    dayName: string;
    musclesWorked: string[];
    warmupOptions: string[];
    explanation: string;
    exercises: SharedExercise[];
  }[];
};

/** La rutina tal como la ve quien abre el enlace: solo el plan, sin pesos, notas, progreso ni dueño. */
export async function getSharedRoutine(code: string): Promise<SharedRoutine | null> {
  if (!SHARE_CODE_PATTERN.test(code)) return null;
  const routine = await Routine.findOne({ shareCode: code })
    .select('name days')
    .populate({ path: 'days', populate: { path: 'exercises' } })
    .lean<{
      name: string;
      days: {
        dayName: string;
        musclesWorked?: string[];
        warmupOptions?: string[];
        explanation?: string;
        exercises?: (Partial<SharedExercise> & { name: string })[];
      }[];
    }>();
  if (!routine) return null;
  return {
    name: routine.name,
    days: (routine.days ?? []).map((day) => ({
      dayName: day.dayName,
      musclesWorked: day.musclesWorked ?? [],
      warmupOptions: day.warmupOptions ?? [],
      explanation: day.explanation ?? '',
      exercises: (day.exercises ?? []).map((ex) => ({
        name: ex.name,
        muscleGroup: ex.muscleGroup ?? [],
        sets: ex.sets ?? 0,
        reps: ex.reps ?? 0,
        repsUnit: ex.repsUnit === 'seconds' ? 'seconds' : 'count',
        rest: ex.rest ?? '',
        tips: ex.tips ?? [],
        ...(ex.circuitId ? { circuitId: ex.circuitId } : {}),
      })),
    })),
  };
}
