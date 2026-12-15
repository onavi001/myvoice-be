import { z } from 'zod';
import { videoRefSchema } from './videoValidators';

const exerciseInputSchema = z.object({
  _id: z.string().optional(),
  name: z.string().min(1).optional(),
  muscleGroup: z.array(z.string()).optional(),
  sets: z.number().int().nonnegative().optional(),
  reps: z.number().int().nonnegative().optional(),
  repsUnit: z.enum(['count', 'seconds']).optional(),
  weightUnit: z.enum(['kg', 'lb']).optional(),
  weight: z.number().nonnegative().optional(),
  rest: z.string().optional(),
  tips: z.array(z.string()).optional(),
  notes: z.string().optional(),
  circuitId: z.string().optional(),
  completed: z.boolean().optional(),
  videos: z.array(videoRefSchema).max(50).optional(),
});

/** POST /api/days/:id/exercises: el servidor asigna el _id y el nombre es obligatorio. */
export const addExerciseSchema = exerciseInputSchema.omit({ _id: true }).extend({ name: z.string().min(1) });
export type AddExerciseInput = z.infer<typeof addExerciseSchema>;

/**
 * PUT /api/exercises/:id: la app manda el ejercicio completo (con _id, __v y videos poblados).
 * Se aceptan solo los campos editables; el resto se descarta.
 */
export const updateExerciseSchema = exerciseInputSchema.omit({ _id: true }).partial();

export const dayInputSchema = z.object({
  _id: z.string().optional(),
  dayName: z.string().min(1),
  musclesWorked: z.array(z.string()).default([]),
  warmupOptions: z.array(z.string()).default([]),
  explanation: z.string().default(''),
  exercises: z.array(exerciseInputSchema).default([]),
});

export const createRoutineSchema = z.object({
  name: z.string().min(1),
  // couchId no se acepta aquí: las rutinas de coach se asignan solo vía /api/coaches.
  // Zod descarta el campo si un cliente viejo lo envía.
  days: z.array(dayInputSchema).default([]),
});

export const updateRoutineSchema = z.object({
  routineData: z.object({
    name: z.string().min(1).optional(),
    days: z.array(dayInputSchema),
  }),
});

/** PUT /api/days/:id */
export const renameDaySchema = z.object({ dayName: z.string().trim().min(1) });
