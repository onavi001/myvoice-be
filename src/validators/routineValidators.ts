import { z } from 'zod';
import { LIMITS, limitedList, limitedNumber, limitedText } from './limits';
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
  exercises: z.array(exerciseInputSchema).default([]),
});

export const createRoutineSchema = z.object({
  name: limitedText('Nombre', LIMITS.name).min(1),
  // couchId no se acepta aquí: las rutinas de coach se asignan solo vía /api/coaches.
  // Zod descarta el campo si un cliente viejo lo envía.
  days: z.array(dayInputSchema).default([]),
});

export const updateRoutineSchema = z.object({
  routineData: z.object({
    name: limitedText('Nombre', LIMITS.name).min(1).optional(),
    days: z.array(dayInputSchema),
  }),
});

/** PUT /api/days/:id */
export const renameDaySchema = z.object({
  dayName: z.string().trim().min(1).max(LIMITS.name, `Nombre del día: máximo ${LIMITS.name} caracteres`),
});
