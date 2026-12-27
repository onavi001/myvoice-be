import mongoose from 'mongoose';
import Routine from '../models/Routine';
import StarterGraduation, { type GraduationMode } from '../models/StarterGraduation';
import User from '../models/Users';
import { LIMITS, TOO_MANY_ROUTINES } from '../validators/limits';
import { createRoutineWithRelations, populateRoutineById } from './routineService';
import { buildIntermediateRoutine, inferStarterInput } from './starterPlans';
import type { ServiceResult } from './serviceResult';

type GraduationResult = { routine: unknown | null; created: boolean };

/** Sin perfil de entrenamiento se usa una talla media (solo decide las variantes de bajo impacto). */
const DEFAULT_BODY = { heightCm: 170, weightKg: 70 };

/**
 * Graduarse del plan de inicio. «standard» crea al instante el plan intermedio con las mismas respuestas (sin IA);
 * «ai» solo lo registra: la rutina la crea después la IA desde la app. Un registro por plan (la última elección).
 */
export async function graduateStarterPlan(
  userId: string,
  routineId: string,
  mode: GraduationMode
): Promise<ServiceResult<GraduationResult>> {
  const starter = await Routine.findById(routineId).lean();
  if (!starter) return { ok: false, status: 404, message: 'Rutina no encontrada' };
  if (String(starter.userId) !== userId) return { ok: false, status: 403, message: 'No autorizado' };
  if (!starter.starterPlan) return { ok: false, status: 400, message: 'Solo los planes de inicio se gradúan' };

  let routine: unknown | null = null;
  if (mode === 'standard') {
    if ((await Routine.countDocuments({ userId })) >= LIMITS.routinesPerUser) {
      return { ok: false, status: 400, message: TOO_MANY_ROUTINES };
    }
    const populated = await populateRoutineById(routineId);
    if (!populated) return { ok: false, status: 404, message: 'Rutina no encontrada' };
    const saved = populated.toObject() as unknown as {
      name: string;
      days: Array<{ dayName: string; exercises: Array<{ name: string }> }>;
    };
    const user = await User.findById(userId).select('trainingProfile').lean();
    const body = user?.trainingProfile
      ? { heightCm: user.trainingProfile.heightCm, weightKg: user.trainingProfile.weightKg }
      : DEFAULT_BODY;
    const draft = buildIntermediateRoutine({ name: 'Plan intermedio', ...inferStarterInput(saved), ...body });
    const newId = await createRoutineWithRelations({ userId, name: draft.name, days: draft.days });
    routine = await populateRoutineById(newId);
  }

  await StarterGraduation.updateOne(
    { starterRoutineId: new mongoose.Types.ObjectId(routineId) },
    { $set: { mode, userId: new mongoose.Types.ObjectId(userId) }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true }
  );
  return { ok: true, data: { routine, created: mode === 'standard' } };
}
