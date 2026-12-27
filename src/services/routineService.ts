import mongoose from 'mongoose';
import Routine from '../models/Routine';
import Day from '../models/Day';
import Exercise from '../models/Exercise';
import User from '../models/Users';
import { runWithOptionalTransaction } from './transactionService';
import { restoreExpiredAdjustments } from './sessionAdjustService';

type ExerciseInput = {
  _id?: string;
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
  completed?: boolean;
  /** Ids de video o videos poblados; Mongoose los convierte a ObjectId. */
  videos?: (string | { _id?: string; url?: string; isCurrent?: boolean })[];
};

/**
 * Documento de un ejercicio nuevo. El _id del cliente se descarta: puede ser un id temporal (UUID) que
 * Mongo no acepta, o el de un ejercicio ajeno. Los videos pueden llegar poblados ({ _id, url }) o como
 * ids; en la base solo se guardan los ids.
 */
const toExerciseDoc = ({ _id: _ignoredId, videos, ...rest }: ExerciseInput) => ({
  ...rest,
  videos: (videos ?? []).map((video) => (typeof video === 'string' ? video : video._id)).filter(Boolean) as string[],
});

type DayInput = {
  _id?: string;
  dayName: string;
  musclesWorked?: string[];
  warmupOptions?: string[];
  explanation?: string;
  exercises?: ExerciseInput[];
};

export async function createRoutineWithRelations(input: {
  userId: string;
  couchId?: string;
  name: string;
  days: DayInput[];
  starterPlan?: boolean;
}): Promise<string> {
  const { userId, couchId, name, days } = input;
  const starter = input.starterPlan ? { starterPlan: true, starterStage: 1 } : {};

  return runWithOptionalTransaction(
    async (session) => {
      const dayIds: mongoose.Types.ObjectId[] = [];
      for (const incomingDay of days) {
        const exerciseIds: mongoose.Types.ObjectId[] = [];
        for (const incomingExercise of incomingDay.exercises || []) {
          const [exercise] = await Exercise.create([toExerciseDoc(incomingExercise)], { session });
          exerciseIds.push(exercise._id as mongoose.Types.ObjectId);
        }
        const [day] = await Day.create(
          [
            {
              dayName: incomingDay.dayName || 'Día',
              musclesWorked: incomingDay.musclesWorked || [],
              warmupOptions: incomingDay.warmupOptions || [],
              explanation: incomingDay.explanation || '',
              exercises: exerciseIds,
            },
          ],
          { session }
        );
        dayIds.push(day._id as mongoose.Types.ObjectId);
      }

      const [routine] = await Routine.create(
        [
          {
            userId: new mongoose.Types.ObjectId(userId),
            couchId,
            name,
            days: dayIds,
            ...starter,
          },
        ],
        { session }
      );
      return (routine._id as mongoose.Types.ObjectId).toString();
    },
    async () => {
      const dayIds: mongoose.Types.ObjectId[] = [];
      for (const incomingDay of days) {
        const exerciseIds: mongoose.Types.ObjectId[] = [];
        for (const incomingExercise of incomingDay.exercises || []) {
          const exercise = await Exercise.create(toExerciseDoc(incomingExercise));
          exerciseIds.push(exercise._id as mongoose.Types.ObjectId);
        }
        const day = await Day.create({
          dayName: incomingDay.dayName || 'Día',
          musclesWorked: incomingDay.musclesWorked || [],
          warmupOptions: incomingDay.warmupOptions || [],
          explanation: incomingDay.explanation || '',
          exercises: exerciseIds,
        });
        dayIds.push(day._id as mongoose.Types.ObjectId);
      }

      const routine = await Routine.create({
        userId: new mongoose.Types.ObjectId(userId),
        couchId,
        name,
        days: dayIds,
        ...starter,
      });
      return (routine._id as mongoose.Types.ObjectId).toString();
    }
  );
}

export async function deleteRoutineCascade(routineId: string, dayIds: string[]): Promise<void> {
  await runWithOptionalTransaction(
    async (session) => {
      const days = await Day.find({ _id: { $in: dayIds } })
        .session(session)
        .lean();
      const exerciseIds = days.flatMap((day) => (day.exercises || []).map((exerciseId) => exerciseId.toString()));
      if (exerciseIds.length > 0) {
        await Exercise.deleteMany({ _id: { $in: exerciseIds } }).session(session);
      }
      if (dayIds.length > 0) {
        await Day.deleteMany({ _id: { $in: dayIds } }).session(session);
      }
      await Routine.findByIdAndDelete(routineId).session(session);
    },
    async () => {
      const days = await Day.find({ _id: { $in: dayIds } }).lean();
      const exerciseIds = days.flatMap((day) => (day.exercises || []).map((exerciseId) => exerciseId.toString()));
      if (exerciseIds.length > 0) {
        await Exercise.deleteMany({ _id: { $in: exerciseIds } });
      }
      if (dayIds.length > 0) {
        await Day.deleteMany({ _id: { $in: dayIds } });
      }
      await Routine.findByIdAndDelete(routineId);
    }
  );
}

export async function addDayWithExercises(input: {
  routineId: string;
  dayName: string;
  musclesWorked?: string[];
  warmupOptions?: string[];
  explanation?: string;
  exercises?: ExerciseInput[];
}) {
  const { routineId, dayName, musclesWorked, warmupOptions, explanation, exercises } = input;

  return runWithOptionalTransaction(
    async (session) => {
      const exerciseIds: mongoose.Types.ObjectId[] = [];
      for (const exData of exercises || []) {
        const [exercise] = await Exercise.create([toExerciseDoc(exData)], { session });
        exerciseIds.push(exercise._id as mongoose.Types.ObjectId);
      }

      const [day] = await Day.create([{ dayName, musclesWorked, warmupOptions, explanation, exercises: exerciseIds }], {
        session,
      });
      await Routine.findByIdAndUpdate(routineId, { $push: { days: day._id } }, { session });
      return day;
    },
    async () => {
      const exerciseIds: mongoose.Types.ObjectId[] = [];
      for (const exData of exercises || []) {
        const exercise = await Exercise.create(toExerciseDoc(exData));
        exerciseIds.push(exercise._id as mongoose.Types.ObjectId);
      }
      const day = new Day({ dayName, musclesWorked, warmupOptions, explanation, exercises: exerciseIds });
      await day.save();
      await Routine.findByIdAndUpdate(routineId, { $push: { days: day._id } });
      return day;
    }
  );
}

export async function updateRoutineWithRelations(input: {
  routineId: string;
  name?: string;
  days: DayInput[];
  starterStage?: number;
}) {
  const { routineId, name, days, starterStage } = input;
  const routine = await Routine.findById(routineId);
  if (!routine) return null;

  routine.name = name ?? routine.name;
  // Solo un plan de inicio tiene etapa: en otra rutina se ignora.
  if (starterStage !== undefined && routine.starterPlan) routine.starterStage = starterStage;

  // Solo se reutilizan días y ejercicios que ya pertenecen a esta rutina. Un _id ajeno se trata como
  // elemento nuevo; si no, cualquiera con el id de un día o ejercicio de otro usuario podría editarlo.
  const ownDays = await Day.find({ _id: { $in: routine.days as unknown as mongoose.Types.ObjectId[] } });
  const ownDayById = new Map(ownDays.map((day) => [day._id.toString(), day]));
  const ownExerciseIds = new Set(
    ownDays.flatMap((day) => (day.exercises as unknown as mongoose.Types.ObjectId[]).map((id) => id.toString()))
  );

  // Cada documento se reutiliza una sola vez: si el mismo _id llega repetido, las demás veces se guarda una
  // copia nueva, para no dejar el mismo día o ejercicio dos veces en la rutina.
  const usedDayIds = new Set<string>();
  const usedExerciseIds = new Set<string>();

  const nextDayIds: mongoose.Types.ObjectId[] = [];
  for (const incomingDay of days) {
    const reuseDay = Boolean(incomingDay._id && !usedDayIds.has(incomingDay._id));
    let dayDoc = (reuseDay && incomingDay._id && ownDayById.get(incomingDay._id)) || null;
    if (dayDoc) usedDayIds.add(dayDoc._id.toString());

    if (!dayDoc) {
      dayDoc = new Day({
        dayName: incomingDay.dayName || 'Día',
        musclesWorked: incomingDay.musclesWorked || [],
        warmupOptions: incomingDay.warmupOptions || [],
        explanation: incomingDay.explanation || '',
        exercises: [],
      });
    } else {
      dayDoc.dayName = incomingDay.dayName ?? dayDoc.dayName;
      dayDoc.musclesWorked = incomingDay.musclesWorked ?? dayDoc.musclesWorked;
      dayDoc.warmupOptions = incomingDay.warmupOptions ?? dayDoc.warmupOptions;
      dayDoc.explanation = incomingDay.explanation ?? dayDoc.explanation;
    }

    const nextExerciseIds: mongoose.Types.ObjectId[] = [];
    for (const incomingExercise of incomingDay.exercises || []) {
      const isOwnExercise = Boolean(
        incomingExercise._id && ownExerciseIds.has(incomingExercise._id) && !usedExerciseIds.has(incomingExercise._id)
      );
      let exerciseDoc = isOwnExercise ? await Exercise.findById(incomingExercise._id) : null;
      if (exerciseDoc) usedExerciseIds.add(exerciseDoc._id.toString());
      if (!exerciseDoc) {
        exerciseDoc = new Exercise({
          name: incomingExercise.name || 'Ejercicio',
          muscleGroup: incomingExercise.muscleGroup || [],
          sets: incomingExercise.sets ?? 3,
          reps: incomingExercise.reps ?? 10,
          repsUnit: incomingExercise.repsUnit ?? 'count',
          weightUnit: incomingExercise.weightUnit ?? 'kg',
          weight: incomingExercise.weight ?? 0,
          rest: incomingExercise.rest ?? '60',
          tips: incomingExercise.tips || [],
          notes: incomingExercise.notes || '',
          circuitId: incomingExercise.circuitId || '',
          completed: incomingExercise.completed ?? false,
          videos: incomingExercise.videos || [],
        });
      } else {
        const { _id: _ignoredId, ...changes } = incomingExercise;
        Object.assign(exerciseDoc, changes);
      }
      await exerciseDoc.save();
      nextExerciseIds.push(exerciseDoc._id as mongoose.Types.ObjectId);
    }
    dayDoc.exercises = nextExerciseIds;
    await dayDoc.save();
    nextDayIds.push(dayDoc._id as mongoose.Types.ObjectId);
  }

  routine.days = nextDayIds;
  await routine.save();

  // Los días y ejercicios que se quitaron al editar ya no los usa ninguna rutina: se borran, igual que al
  // eliminar un día, un ejercicio o la rutina entera.
  const removedDayIds = ownDays.map((day) => day._id.toString()).filter((id) => !usedDayIds.has(id));
  const removedExerciseIds = [...ownExerciseIds].filter((id) => !usedExerciseIds.has(id));
  if (removedExerciseIds.length > 0) await Exercise.deleteMany({ _id: { $in: removedExerciseIds } });
  if (removedDayIds.length > 0) await Day.deleteMany({ _id: { $in: removedDayIds } });
  return routine;
}

export async function populateRoutineById(routineId: string) {
  await restoreExpiredAdjustments();
  return Routine.findById(routineId).populate({
    path: 'days',
    populate: { path: 'exercises', populate: { path: 'videos' } },
  });
}

export async function listRoutinesForUser(userId: string) {
  // Los ajustes de "solo por hoy" vencidos se deshacen antes de devolver las rutinas.
  await restoreExpiredAdjustments();
  const coachId = new mongoose.Types.ObjectId(userId);
  const user = await User.findById(coachId).lean();
  const baseFilter = { name: { $ne: null } };
  const hasDays = { 'days.0': { $exists: true } };
  const populate = {
    path: 'days',
    populate: { path: 'exercises', populate: { path: 'videos' } },
  } as const;

  if (user?.role === 'coach') {
    return Routine.find({
      ...baseFilter,
      $or: [
        {
          userId: coachId,
          $or: [{ couchId: { $exists: false } }, { couchId: null }],
        },
        { couchId: coachId, ...hasDays },
      ],
    })
      .populate(populate)
      .lean();
  }

  return Routine.find({ ...baseFilter, ...hasDays, userId: coachId })
    .populate(populate)
    .lean();
}

/** Owner, assigning coach, or the client's active coach may access the routine. */
export async function canUserAccessRoutine(
  userId: string,
  routine: { userId?: unknown; couchId?: unknown }
): Promise<boolean> {
  const ownerId = routine.userId?.toString();
  if (ownerId === userId) return true;
  if (routine.couchId?.toString() === userId) return true;
  if (!ownerId) return false;
  const client = await User.exists({ _id: ownerId, coachId: userId });
  return Boolean(client);
}

export async function buildRoutineAccessQuery(userId: string) {
  const clientIds = await User.find({ coachId: userId }).distinct('_id');
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const orClauses: Record<string, unknown>[] = [{ userId: userObjectId }, { couchId: userObjectId }];
  if (clientIds.length > 0) {
    orClauses.push({ userId: { $in: clientIds } });
  }
  return { $or: orClauses };
}

export async function getRoutineForUser(userId: string, routineId: string) {
  const routine = await populateRoutineById(routineId);
  if (!routine) return { status: 'not_found' as const };
  if (!(await canUserAccessRoutine(userId, routine))) {
    return { status: 'forbidden' as const };
  }
  return { status: 'ok' as const, routine };
}

export async function resetRoutineProgressForUser(userId: string, routineId: string) {
  const routine = await Routine.findById(routineId).populate({ path: 'days', populate: { path: 'exercises' } });
  if (!routine) return { status: 'not_found' as const };
  if (!(await canUserAccessRoutine(userId, routine))) {
    return { status: 'forbidden' as const };
  }
  const exerciseIds: string[] = [];
  for (const day of routine.days as unknown as Array<{ exercises: Array<{ _id: mongoose.Types.ObjectId }> }>) {
    for (const exercise of day.exercises || []) {
      exerciseIds.push(exercise._id.toString());
    }
  }
  if (exerciseIds.length > 0) {
    await Exercise.updateMany({ _id: { $in: exerciseIds } }, { $set: { completed: false } });
  }
  return { status: 'ok' as const };
}
