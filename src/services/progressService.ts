import mongoose from 'mongoose';
import Day from '../models/Day';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import { LIMITS, TOO_MANY_PROGRESS } from '../validators/limits';
import type { ProgressInput, ProgressUpdateInput } from '../validators/progressValidators';

type ServiceError = { ok: false; status: number; message: string };
type ServiceOk<T> = { ok: true; data: T };
type ServiceResult<T> = ServiceOk<T> | ServiceError;

const NOT_YOUR_EXERCISE: ServiceError = { ok: false, status: 404, message: 'Ese ejercicio no está en tus rutinas' };

/** El ejercicio está en ese día, el día en esa rutina y la rutina es del usuario (propia o asignada por su coach). */
async function isOwnExercise(
  userId: string,
  ids: { routineId: string; dayId: string; exerciseId: string }
): Promise<boolean> {
  const [routine, day] = await Promise.all([
    Routine.exists({ _id: ids.routineId, userId, days: ids.dayId }),
    Day.exists({ _id: ids.dayId, exercises: ids.exerciseId }),
  ]);
  return Boolean(routine && day);
}

export async function listProgressService(
  userId: string,
  filters: { routineId?: string; startDate?: string; endDate?: string }
): Promise<ServiceResult<unknown[]>> {
  const query: Record<string, unknown> = { userId: new mongoose.Types.ObjectId(userId) };
  if (filters.routineId) query.routineId = new mongoose.Types.ObjectId(filters.routineId);
  if (filters.startDate && filters.endDate) {
    query.date = { $gte: new Date(filters.startDate), $lte: new Date(filters.endDate) };
  }
  const progress = await Progress.find(query).lean();
  return { ok: true, data: progress };
}

export async function createProgressService(userId: string, payload: ProgressInput): Promise<ServiceResult<unknown>> {
  const data = {
    ...payload,
    routineId: new mongoose.Types.ObjectId(payload.routineId),
    dayId: new mongoose.Types.ObjectId(payload.dayId),
    exerciseId: new mongoose.Types.ObjectId(payload.exerciseId),
    date: payload.date ? new Date(payload.date) : new Date(),
    userId: new mongoose.Types.ObjectId(userId),
  };
  if (!(await isOwnExercise(userId, payload))) return NOT_YOUR_EXERCISE;
  if ((await Progress.countDocuments({ userId: data.userId })) >= LIMITS.progressPerUser) {
    return { ok: false, status: 400, message: TOO_MANY_PROGRESS };
  }
  const created = await Progress.create(data);
  return { ok: true, data: created };
}

export async function updateProgressService(
  userId: string,
  progressId: string,
  payload: ProgressUpdateInput
): Promise<ServiceResult<unknown>> {
  // Un registro antiguo puede apuntar a una rutina ya borrada: solo se comprueban los ids si cambian.
  if (payload.routineId || payload.dayId || payload.exerciseId) {
    const current = await Progress.findOne({ _id: progressId, userId }).select('routineId dayId exerciseId').lean();
    if (!current) return { ok: false, status: 404, message: 'Progreso no encontrado' };
    const next = {
      routineId: payload.routineId ?? String(current.routineId),
      dayId: payload.dayId ?? String(current.dayId),
      exerciseId: payload.exerciseId ?? String(current.exerciseId),
    };
    const changed =
      next.routineId !== String(current.routineId) ||
      next.dayId !== String(current.dayId) ||
      next.exerciseId !== String(current.exerciseId);
    if (changed && !(await isOwnExercise(userId, next))) return NOT_YOUR_EXERCISE;
  }
  const updatePayload: Record<string, unknown> = { ...payload };
  if (payload.routineId) updatePayload.routineId = new mongoose.Types.ObjectId(payload.routineId);
  if (payload.dayId) updatePayload.dayId = new mongoose.Types.ObjectId(payload.dayId);
  if (payload.exerciseId) updatePayload.exerciseId = new mongoose.Types.ObjectId(payload.exerciseId);
  if (payload.date) updatePayload.date = new Date(payload.date);

  const updated = await Progress.findOneAndUpdate({ _id: progressId, userId }, updatePayload, {
    new: true,
    runValidators: true,
  });
  if (!updated) return { ok: false, status: 404, message: 'Progreso no encontrado' };
  return { ok: true, data: updated };
}

export async function deleteProgressService(
  userId: string,
  progressId: string
): Promise<ServiceResult<{ id: string }>> {
  const deleted = await Progress.findOneAndDelete({ _id: progressId, userId });
  if (!deleted) return { ok: false, status: 404, message: 'Progreso no encontrado' };
  return { ok: true, data: { id: progressId } };
}

export async function clearProgressService(userId: string): Promise<ServiceResult<{ cleared: true }>> {
  await Progress.deleteMany({ userId: new mongoose.Types.ObjectId(userId) });
  return { ok: true, data: { cleared: true } };
}
