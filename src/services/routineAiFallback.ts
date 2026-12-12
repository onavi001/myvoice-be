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

export function pickExercisesForDay(
  pool: ExerciseTemplate[],
  usedNames: Set<string>,
  count: number
): ExerciseTemplate[] {
  const available = pool.filter((item) => !usedNames.has(item.name));
  const source = available.length >= count ? available : pool;
  return source.slice(0, count);
}

export function completeGeneratedDays(
  partialDays: Array<ReturnType<typeof normalizeGeneratedDay>>,
  dayCount: number,
  exercisesPerDay: number,
  input: { goal: RoutineGoal; level: RoutineLevel; equipment: RoutineEquipment; notes: string }
) {
  const filteredPool = EXERCISE_POOL.filter((item) => item.equipment.includes(input.equipment));
  const trainingPool = filteredPool.length > 0 ? filteredPool : EXERCISE_POOL;
  const usedNames = new Set<string>();
  partialDays.forEach((day) => day.exercises.forEach((exercise) => usedNames.add(exercise.name)));

  const completedDays = [...partialDays];

  for (let i = 0; i < completedDays.length; i += 1) {
    const day = completedDays[i];
    if (day.exercises.length < exercisesPerDay) {
      const missing = exercisesPerDay - day.exercises.length;
      const extraTemplates = pickExercisesForDay(trainingPool, usedNames, missing);
      const extraExercises = extraTemplates.map((template, index) => {
        usedNames.add(template.name);
        const scheme = getGoalScheme(input.goal, input.level, template);
        return {
          _id: new mongoose.Types.ObjectId().toString(),
          name: template.name,
          muscleGroup: template.muscleGroup,
          sets: scheme.sets,
          reps: scheme.reps,
          repsUnit:
            input.goal === 'resistencia' && template.name === 'Plancha' ? ('seconds' as const) : ('count' as const),
          weightUnit: scheme.weightUnit,
          weight:
            input.equipment === 'casa' ? 0 : input.level === 'avanzado' ? 25 : input.level === 'intermedio' ? 15 : 8,
          rest: scheme.rest,
          tips: template.tips,
          completed: false,
          videos: [],
          notes: '',
          circuitId: day.exercises.length + index >= 2 && input.goal === 'resistencia' ? `C${i + 1}` : '',
        };
      });
      day.exercises = [...day.exercises, ...extraExercises].slice(0, exercisesPerDay);
      day.musclesWorked = Array.from(new Set(day.exercises.flatMap((exercise) => exercise.muscleGroup)));
    } else if (day.exercises.length > exercisesPerDay) {
      day.exercises = day.exercises.slice(0, exercisesPerDay);
      day.musclesWorked = Array.from(new Set(day.exercises.flatMap((exercise) => exercise.muscleGroup)));
    }
  }

  for (let i = completedDays.length; i < dayCount; i += 1) {
    const exerciseTemplates = pickExercisesForDay(trainingPool, usedNames, exercisesPerDay);
    for (const template of exerciseTemplates) usedNames.add(template.name);
    const exercises = exerciseTemplates.map((template, exerciseIndex) => {
      const scheme = getGoalScheme(input.goal, input.level, template);
      return {
        name: template.name,
        muscleGroup: template.muscleGroup,
        sets: scheme.sets,
        reps: scheme.reps,
        repsUnit: input.goal === 'resistencia' && template.name === 'Plancha' ? 'seconds' : 'count',
        weightUnit: scheme.weightUnit,
        weight:
          input.equipment === 'casa' ? 0 : input.level === 'avanzado' ? 25 : input.level === 'intermedio' ? 15 : 8,
        rest: scheme.rest,
        tips: template.tips,
        notes: '',
        circuitId: exerciseIndex >= 2 && input.goal === 'resistencia' ? `C${i + 1}` : '',
      } as GeneratedExercise;
    });
    completedDays.push(
      normalizeGeneratedDay(
        {
          dayName: `Dia ${i + 1}`,
          musclesWorked: Array.from(new Set(exercises.flatMap((item) => item.muscleGroup))),
          warmupOptions: ['Movilidad articular', 'Activacion de core'],
          explanation:
            `Sesion enfocada en ${input.goal} para nivel ${input.level}. ${input.notes ? `Nota: ${input.notes}` : ''}`.trim(),
          exercises,
        },
        i
      )
    );
  }

  return completedDays.slice(0, dayCount);
}
