// Completa con el pool local de ejercicios lo que la IA no devuelve (días o ejercicios faltantes).
import mongoose from 'mongoose';
import { type RoutineEquipment, type RoutineGoal, type RoutineLevel } from './routineExercisePlan';
import { EXERCISE_POOL, type ExerciseTemplate } from './routineExercisePool';
import { type GeneratedExercise, normalizeGeneratedDay } from './routineAiParsing';

export function getGoalScheme(goal: RoutineGoal, level: RoutineLevel, template: ExerciseTemplate) {
  const levelFactor = level === 'principiante' ? 0 : level === 'intermedio' ? 1 : 2;
  if (goal === 'fuerza')
    return {
      sets: Math.min(6, template.strengthSets + levelFactor),
      reps: Math.max(3, template.strengthReps - (levelFactor > 0 ? 1 : 0)),
      rest: '120',
      weightUnit: 'kg' as const,
    };
  if (goal === 'resistencia')
    return {
      sets: Math.max(2, template.enduranceSets),
      reps: template.enduranceReps + levelFactor * 2,
      rest: '45',
      weightUnit: 'kg' as const,
    };
  return {
    sets: Math.min(5, template.hypertrophySets + (level === 'avanzado' ? 1 : 0)),
    reps: template.hypertrophyReps,
    rest: '75',
    weightUnit: 'kg' as const,
  };
}

/** Cuántas veces y en qué día se usó por última vez cada ejercicio de la rutina. */
export type ExerciseUsage = Map<string, { count: number; lastDay: number }>;

/** Identifica un día por sus ejercicios, sin importar el orden. */
export const dayKey = (exercises: Array<{ name: string }>) =>
  exercises
    .map((exercise) => exercise.name)
    .sort()
    .join('|');

export function recordUsage(usage: ExerciseUsage, name: string, dayIndex: number) {
  usage.set(name, { count: (usage.get(name)?.count ?? 0) + 1, lastDay: dayIndex });
}

/**
 * Elige los ejercicios de un día: primero los menos usados en la rutina, luego los usados hace más tiempo y, a
 * igualdad, empezando en un punto distinto cada día. Así, aunque el pool sea corto, ningún día copia a otro.
 */
export function pickExercisesForDay(
  pool: ExerciseTemplate[],
  usage: ExerciseUsage,
  count: number,
  dayIndex: number,
  exclude: ReadonlySet<string> = new Set(),
  previousDays: ReadonlySet<string> = new Set()
): ExerciseTemplate[] {
  const size = pool.length;
  const statsOf = (name: string) => usage.get(name) ?? { count: 0, lastDay: -1 };
  const candidates = pool
    .map((template, index) => ({ template, order: (index - dayIndex + size) % size, stats: statsOf(template.name) }))
    .filter(({ template }) => !exclude.has(template.name))
    .sort((a, b) => a.stats.count - b.stats.count || a.stats.lastDay - b.stats.lastDay || a.order - b.order)
    .map(({ template }) => template);
  const picked = candidates.slice(0, count);
  // Si el pool se reparte exacto entre los días, la segunda vuelta copiaría la primera: se cambia el último.
  for (let next = count; next < candidates.length && previousDays.has(dayKey(picked)); next += 1) {
    picked[picked.length - 1] = candidates[next];
  }
  for (const template of picked) recordUsage(usage, template.name, dayIndex);
  return picked;
}

type PoolInput = { goal: RoutineGoal; level: RoutineLevel; equipment: RoutineEquipment; notes: string };

function poolExercise(template: ExerciseTemplate, input: PoolInput, circuitId: string) {
  const scheme = getGoalScheme(input.goal, input.level, template);
  const suggestedWeight = input.level === 'avanzado' ? 25 : input.level === 'intermedio' ? 15 : 8;
  return {
    name: template.name,
    muscleGroup: template.muscleGroup,
    sets: scheme.sets,
    reps: scheme.reps,
    repsUnit: template.timed ? ('seconds' as const) : ('count' as const),
    weightUnit: scheme.weightUnit,
    weight: input.equipment === 'casa' || template.bodyweight ? 0 : suggestedWeight,
    rest: scheme.rest,
    tips: template.tips,
    notes: '',
    circuitId,
  };
}

export function completeGeneratedDays(
  partialDays: Array<ReturnType<typeof normalizeGeneratedDay>>,
  dayCount: number,
  exercisesPerDay: number,
  input: PoolInput
) {
  const filteredPool = EXERCISE_POOL.filter((item) => item.equipment.includes(input.equipment));
  const trainingPool = filteredPool.length > 0 ? filteredPool : EXERCISE_POOL;
  const usage: ExerciseUsage = new Map();
  partialDays.forEach((day, dayIndex) =>
    day.exercises.forEach((exercise) => recordUsage(usage, exercise.name, dayIndex))
  );

  const completedDays = [...partialDays];
  const seenDays = new Set<string>();

  for (let i = 0; i < completedDays.length; i += 1) {
    const day = completedDays[i];
    if (day.exercises.length < exercisesPerDay) {
      const missing = exercisesPerDay - day.exercises.length;
      const inDay = new Set(day.exercises.map((exercise) => exercise.name));
      const extraTemplates = pickExercisesForDay(trainingPool, usage, missing, i, inDay);
      const extraExercises = extraTemplates.map((template, index) => ({
        _id: new mongoose.Types.ObjectId().toString(),
        ...poolExercise(
          template,
          input,
          day.exercises.length + index >= 2 && input.goal === 'resistencia' ? `C${i + 1}` : ''
        ),
        completed: false,
        videos: [],
      }));
      day.exercises = [...day.exercises, ...extraExercises].slice(0, exercisesPerDay);
      day.musclesWorked = Array.from(new Set(day.exercises.flatMap((exercise) => exercise.muscleGroup)));
    } else if (day.exercises.length > exercisesPerDay) {
      day.exercises = day.exercises.slice(0, exercisesPerDay);
      day.musclesWorked = Array.from(new Set(day.exercises.flatMap((exercise) => exercise.muscleGroup)));
    }
  }

  for (let i = completedDays.length; i < dayCount; i += 1) {
    completedDays.slice(0, i).forEach((previous) => seenDays.add(dayKey(previous.exercises)));
    const exerciseTemplates = pickExercisesForDay(trainingPool, usage, exercisesPerDay, i, new Set(), seenDays);
    const exercises = exerciseTemplates.map(
      (template, exerciseIndex) =>
        poolExercise(
          template,
          input,
          exerciseIndex >= 2 && input.goal === 'resistencia' ? `C${i + 1}` : ''
        ) as GeneratedExercise
    );
    completedDays.push(
      normalizeGeneratedDay(
        {
          dayName: `Día ${i + 1}`,
          musclesWorked: Array.from(new Set(exercises.flatMap((item) => item.muscleGroup))),
          warmupOptions: ['Movilidad articular', 'Activación de core'],
          explanation:
            `Sesión enfocada en ${input.goal} para nivel ${input.level}. ${input.notes ? `Nota: ${input.notes}` : ''}`.trim(),
          exercises,
        },
        i
      )
    );
  }

  return completedDays.slice(0, dayCount);
}
