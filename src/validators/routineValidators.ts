import { z } from 'zod';
import { LIMITS, TOO_MANY_DAYS, TOO_MANY_EXERCISES, limitedList, limitedNumber, limitedText } from './limits';
import { videoRefSchema } from './videoValidators';

const exerciseInputSchema = z.object({
  _id: z.string().optional(),
  name: limitedText('Nombre', LIMITS.name).min(1).optional(),
  muscleGroup: limitedList('Músculos').optional(),
  sets: limitedNumber('Series', LIMITS.sets).int().nonnegative().optional(),
  reps: limitedNumber('Repeticiones', LIMITS.reps).int().nonnegative().optional(),
  repsUnit: z.enum(['count', 'seconds']).optional(),
  weightUnit: z.enum(['kg', 'lb']).optional(),
  weight: limitedNumber('Peso', LIMITS.weight).nonnegative().optional(),
  rest: limitedText('Descanso', LIMITS.short).optional(),
  tips: limitedList('Consejos', LIMITS.tip).optional(),
  notes: limitedText('Notas', LIMITS.long).optional(),
  circuitId: limitedText('Circuito', LIMITS.short).optional(),
  completed: z.boolean().optional(),
  videos: z.array(videoRefSchema).max(50).optional(),
});

/** POST /api/days/:id/exercises: el servidor asigna el _id y el nombre es obligatorio. */
export const addExerciseSchema = exerciseInputSchema
  .omit({ _id: true })
  .extend({ name: limitedText('Nombre', LIMITS.name).min(1) });
export type AddExerciseInput = z.infer<typeof addExerciseSchema>;

/**
 * PUT /api/exercises/:id: la app manda el ejercicio completo (con _id, __v y videos poblados).
 * Se aceptan solo los campos editables; el resto se descarta.
 */
export const updateExerciseSchema = exerciseInputSchema.omit({ _id: true }).partial();

export const dayInputSchema = z.object({
  _id: z.string().optional(),
  dayName: limitedText('Nombre del día', LIMITS.name).min(1),
  musclesWorked: limitedList('Músculos').default([]),
  warmupOptions: limitedList('Calentamiento').default([]),
  explanation: limitedText('Explicación', LIMITS.long).default(''),
  exercises: z.array(exerciseInputSchema).max(LIMITS.exercisesPerDay, TOO_MANY_EXERCISES).default([]),
});

export const createRoutineSchema = z.object({
  name: limitedText('Nombre', LIMITS.name).min(1),
  // couchId no se acepta aquí: las rutinas de coach se asignan solo vía /api/coaches.
  // Zod descarta el campo si un cliente viejo lo envía.
  days: z.array(dayInputSchema).max(LIMITS.days, TOO_MANY_DAYS).default([]),
  /** El plan de inicio que generó el servidor; empieza en la etapa 1. */
  starterPlan: z.boolean().optional(),
});

export const STARTER_STAGE_MAX = 3;

export const updateRoutineSchema = z.object({
  routineData: z.object({
    name: limitedText('Nombre', LIMITS.name).min(1).optional(),
    days: z.array(dayInputSchema).max(LIMITS.days, TOO_MANY_DAYS),
    starterStage: z.number().int().min(1).max(STARTER_STAGE_MAX).optional(),
  }),
});

/** PUT /api/days/:id */
export const renameDaySchema = z.object({
  dayName: z.string().trim().min(1).max(LIMITS.name, `Nombre del día: máximo ${LIMITS.name} caracteres`),
});

/** Nombre y notas que se mandan a la IA: el nombre lleva luego " (objetivo)" y debe seguir cabiendo en una rutina. */
const AI_NAME_MAX = 120;
const AI_NOTES_MAX = 1000;
const aiName = limitedText('Nombre', AI_NAME_MAX).optional();
const aiNotes = limitedText('Notas', AI_NOTES_MAX).optional();

/**
 * POST /api/routines/generate. Los números se aceptan tal cual (el servicio los acota y usa valores por defecto);
 * los textos y opciones se validan porque van al prompt de la IA.
 */
export const generateRoutineSchema = z.object({
  name: aiName,
  notes: aiNotes,
  goal: z.enum(['fuerza', 'hipertrofia', 'resistencia']).optional(),
  level: z.enum(['principiante', 'intermedio', 'avanzado']).optional(),
  equipment: z.enum(['gym', 'casa', 'pesas']).optional(),
  biologicalSex: z.enum(['masculino', 'femenino']).optional(),
  /** Plan de inicio: qué zona priorizar. Las apps anteriores no lo mandan (equilibrado). */
  focus: z.enum(['equilibrado', 'pierna_gluteo', 'tren_superior']).optional(),
  days: z.unknown().optional(),
  heightCm: z.unknown().optional(),
  weightKg: z.unknown().optional(),
  sessionDurationMin: z.unknown().optional(),
});

/** POST /api/routines/generate-from-import. El texto del documento se recorta en el servicio. */
export const importRoutineSchema = z.object({
  name: aiName,
  notes: aiNotes,
  extractedText: z.string().optional(),
  images: z.array(z.string()).optional(),
});
