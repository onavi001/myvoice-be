// Lado del coach: sus clientes, su actividad, sus rutinas y progreso, asignaciones y desvinculación.
import mongoose from 'mongoose';
import Progress from '../models/Progress';
import Routine from '../models/Routine';
import User from '../models/Users';
import { COACH_ASSIGNMENT_MESSAGE_MAX } from '../config/coach';
import { listProgressService } from './progressService';
import { createRoutineWithRelations } from './routineService';
import { CLIENT_PROFILE_SELECT, coachNotesFor, serializeClientForCoach } from './coachSerializers';
import { parseGoals } from '../utils/goals';
import type { ServiceResult } from './serviceResult';
import { localDateKey, localDaysBetween, startOfLocalWeek } from '../utils/userDay';
import { CLIENT_TOO_MANY_ROUTINES, LIMITS, limitIssueMessage } from '../validators/limits';
import { updateProfileSchema } from '../validators/profileValidators';

async function buildClientActivitySummaries(
  clientIds: mongoose.Types.ObjectId[],
  timezoneOffset?: number
): Promise<
  Map<string, { lastSessionAt: string | null; daysSinceLastSession: number | null; weekTrainingDays: number }>
> {
  const result = new Map<
    string,
    { lastSessionAt: string | null; daysSinceLastSession: number | null; weekTrainingDays: number }
  >();
  if (clientIds.length === 0) return result;

  const now = new Date();
  const weekStart = startOfLocalWeek(now, timezoneOffset);
  const [latestSessions, weekEntries] = await Promise.all([
    Progress.aggregate<{ _id: mongoose.Types.ObjectId; lastSessionAt: Date }>([
      { $match: { userId: { $in: clientIds }, completed: true } },
      { $sort: { date: -1 } },
      { $group: { _id: '$userId', lastSessionAt: { $first: '$date' } } },
    ]),
    Progress.find({
      userId: { $in: clientIds },
      completed: true,
      date: { $gte: weekStart },
    })
      .select('userId date')
      .lean(),
  ]);

  const weekDaysByClient = new Map<string, Set<string>>();
  for (const entry of weekEntries) {
    const clientKey = entry.userId.toString();
    if (!weekDaysByClient.has(clientKey)) weekDaysByClient.set(clientKey, new Set());
    weekDaysByClient.get(clientKey)!.add(localDateKey(new Date(entry.date), timezoneOffset));
  }

  for (const row of latestSessions) {
    const clientKey = row._id.toString();
    const lastSessionAt = new Date(row.lastSessionAt).toISOString();
    // La fecha del progreso la elige la app: una futura cuenta como de hoy.
    const daysSinceLastSession = Math.max(0, localDaysBetween(new Date(row.lastSessionAt), now, timezoneOffset));
    result.set(clientKey, {
      lastSessionAt,
      daysSinceLastSession,
      weekTrainingDays: weekDaysByClient.get(clientKey)?.size ?? 0,
    });
  }

  for (const clientId of clientIds) {
    const clientKey = clientId.toString();
    if (!result.has(clientKey)) {
      result.set(clientKey, { lastSessionAt: null, daysSinceLastSession: null, weekTrainingDays: 0 });
    }
  }

  return result;
}

/** `timezoneOffset`: el de la app del coach, para contar la actividad en sus días (ver utils/userDay). */
export async function listClientsService(coachId: string, timezoneOffset?: number): Promise<ServiceResult<unknown[]>> {
  const clients = await User.find({ coachId }).select(CLIENT_PROFILE_SELECT).lean();
  const clientIds = clients.map((c) => c._id);
  const activityByClient = await buildClientActivitySummaries(clientIds, timezoneOffset);

  const enriched = await Promise.all(
    clients.map(async (client) => {
      const assignedRoutineCount = await Routine.countDocuments({
        userId: client._id,
        couchId: coachId,
      });
      const clientKey = client._id.toString();
      return {
        ...serializeClientForCoach(client),
        assignedRoutineCount,
        activity: activityByClient.get(clientKey) ?? {
          lastSessionAt: null,
          daysSinceLastSession: null,
          weekTrainingDays: 0,
        },
      };
    })
  );
  return { ok: true, data: enriched };
}

export async function getClientProfileService(coachId: string, clientId: string): Promise<ServiceResult<unknown>> {
  const client = await User.findOne({ _id: clientId, coachId }).select(`${CLIENT_PROFILE_SELECT} +coachNotes`).lean();
  if (!client) return { ok: false, status: 404, message: 'Cliente no encontrado' };
  return { ok: true, data: { ...serializeClientForCoach(client), coachNotes: coachNotesFor(client, coachId) } };
}

export const COACH_NOTES_MAX = 2000;

export async function updateClientProfileService(
  coachId: string,
  clientId: string,
  updates: { goals?: unknown; notes?: unknown; coachNotes?: unknown }
): Promise<ServiceResult<unknown>> {
  if (updates.notes !== undefined && typeof updates.notes !== 'string') {
    return { ok: false, status: 400, message: 'Las notas deben ser texto' };
  }
  if (updates.coachNotes !== undefined) {
    if (typeof updates.coachNotes !== 'string') {
      return { ok: false, status: 400, message: 'Las notas privadas deben ser texto' };
    }
    if (updates.coachNotes.length > COACH_NOTES_MAX) {
      return { ok: false, status: 400, message: `Las notas privadas no pueden superar ${COACH_NOTES_MAX} caracteres` };
    }
  }
  // Los mismos límites que cuando el cliente edita su perfil.
  const limits = updateProfileSchema.pick({ notes: true, goals: true }).safeParse({
    notes: typeof updates.notes === 'string' ? updates.notes : undefined,
    goals:
      typeof updates.goals === 'string'
        ? updates.goals
        : Array.isArray(updates.goals)
          ? updates.goals.map(String)
          : undefined,
  });
  if (!limits.success) {
    return { ok: false, status: 400, message: limitIssueMessage(limits.error.issues) ?? 'Datos del cliente inválidos' };
  }
  const client = await User.findOne({ _id: clientId, coachId });
  if (!client) return { ok: false, status: 404, message: 'Cliente no encontrado' };
  if (updates.goals !== undefined) {
    if (typeof updates.goals === 'string' || Array.isArray(updates.goals)) client.goals = parseGoals(updates.goals);
  }
  if (typeof updates.notes === 'string') client.notes = updates.notes;
  if (typeof updates.coachNotes === 'string') {
    client.coachNotes = { coachId: new mongoose.Types.ObjectId(coachId), text: updates.coachNotes };
  }
  await client.save();
  const serialized = await User.findById(client._id).select(`${CLIENT_PROFILE_SELECT} +coachNotes`).lean();
  if (!serialized) return { ok: false, status: 404, message: 'Cliente no encontrado' };
  return { ok: true, data: { ...serializeClientForCoach(serialized), coachNotes: coachNotesFor(serialized, coachId) } };
}

export async function listClientRoutinesService(coachId: string, clientId: string): Promise<ServiceResult<unknown[]>> {
  const client = await User.findOne({ _id: clientId, coachId }).lean();
  if (!client) return { ok: false, status: 404, message: 'Cliente no encontrado' };
  const routines = await Routine.find({ userId: clientId })
    .populate({ path: 'days', populate: { path: 'exercises', populate: { path: 'videos' } } })
    .lean();
  return { ok: true, data: routines };
}

export async function listClientProgressService(
  coachId: string,
  clientId: string,
  filters: { routineId?: string; startDate?: string; endDate?: string }
): Promise<ServiceResult<unknown[]>> {
  const client = await User.findOne({ _id: clientId, coachId }).lean();
  if (!client) return { ok: false, status: 404, message: 'Cliente no encontrado' };
  return listProgressService(clientId, filters);
}

export async function assignClientRoutineService(
  coachId: string,
  clientId: string,
  routineId: string,
  assignedName: string,
  coachMessage?: string
): Promise<ServiceResult<unknown>> {
  const client = await User.findOne({ _id: clientId, coachId }).lean();
  if (!client) return { ok: false, status: 404, message: 'Cliente no encontrado' };
  const sourceRoutine = await Routine.findById(routineId)
    .populate({
      path: 'days',
      populate: { path: 'exercises' },
    })
    .lean();
  if (!sourceRoutine) return { ok: false, status: 404, message: 'Rutina no encontrada' };
  if (sourceRoutine.userId.toString() !== coachId) {
    return { ok: false, status: 403, message: 'Solo puedes asignar rutinas que hayas creado' };
  }
  if ((await Routine.countDocuments({ userId: clientId })) >= LIMITS.routinesPerUser) {
    return { ok: false, status: 400, message: CLIENT_TOO_MANY_ROUTINES };
  }

  const trimmedMessage = coachMessage?.trim().slice(0, COACH_ASSIGNMENT_MESSAGE_MAX);
  const routineName = assignedName.trim().slice(0, 80) || sourceRoutine.name;
  type PopulatedExercise = {
    name?: string;
    muscleGroup?: string[];
    sets?: number;
    reps?: number;
    repsUnit?: 'count' | 'seconds';
    weightUnit?: 'kg' | 'lb';
    weight?: number;
    rest?: string;
    tips?: string[];
    notes?: string;
    circuitId?: string;
    videos?: mongoose.Types.ObjectId[];
  };
  type PopulatedDay = {
    dayName: string;
    musclesWorked?: string[];
    warmupOptions?: string[];
    explanation?: string;
    exercises?: PopulatedExercise[];
  };

  const days = (sourceRoutine.days as unknown as PopulatedDay[]).map((day) => ({
    dayName: day.dayName,
    musclesWorked: day.musclesWorked || [],
    warmupOptions: day.warmupOptions || [],
    explanation: day.explanation || '',
    exercises: (day.exercises || []).map((exercise) => ({
      name: exercise.name || 'Ejercicio',
      muscleGroup: exercise.muscleGroup || [],
      sets: exercise.sets ?? 3,
      reps: exercise.reps ?? 10,
      repsUnit: exercise.repsUnit || 'count',
      weightUnit: exercise.weightUnit || 'kg',
      weight: exercise.weight ?? 0,
      rest: exercise.rest || '60',
      tips: exercise.tips || [],
      notes: exercise.notes,
      circuitId: exercise.circuitId,
      completed: false,
      // Los videos que eligió el coach se comparten (son referencias): sin ellos, la app del cliente volvía a
      // buscarlos en YouTube.
      videos: (exercise.videos ?? []).map(String),
    })),
  }));

  const assignedRoutineId = await createRoutineWithRelations({
    userId: clientId,
    couchId: coachId,
    name: routineName,
    days,
  });

  if (trimmedMessage) {
    await Routine.findByIdAndUpdate(assignedRoutineId, { coachMessage: trimmedMessage });
  }

  const populated = await Routine.findById(assignedRoutineId).populate({
    path: 'days',
    populate: { path: 'exercises', populate: { path: 'videos' } },
  });
  return { ok: true, data: populated };
}

export async function unlinkCoachFromClient(
  clientId: string,
  coachId: string
): Promise<ServiceResult<{ clientId: string; coachId: string }>> {
  const client = await User.findById(clientId);
  if (!client) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  if (!client.coachId || client.coachId.toString() !== coachId) {
    return { ok: false, status: 400, message: 'No hay relación activa con ese coach' };
  }

  client.coachId = undefined;
  // Las notas privadas eran de ese coach: no se guardan cuando ya no es su cliente.
  client.coachNotes = undefined;
  await client.save();

  await Routine.updateMany(
    { userId: clientId, couchId: coachId },
    { $unset: { couchId: 1, coachMessage: 1, assignmentSeenAt: 1 } }
  );

  return { ok: true, data: { clientId, coachId } };
}

export async function removeClientService(
  coachId: string,
  clientId: string
): Promise<ServiceResult<{ clientId: string; coachId: string }>> {
  const coach = await User.findById(coachId).lean();
  if (!coach) return { ok: false, status: 404, message: 'Usuario no encontrado' };
  if (coach.role !== 'coach') return { ok: false, status: 403, message: 'Solo los coaches pueden eliminar clientes' };

  return unlinkCoachFromClient(clientId, coachId);
}
