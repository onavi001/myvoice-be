import { z } from 'zod';
import { isObjectIdString } from '../utils/objectId';

export const isDateString = (value: string) => !Number.isNaN(Date.parse(value));

const objectId = z.string().refine(isObjectIdString, 'ID inválido');

const progressFields = {
  routineId: objectId,
  routineName: z.string().min(1),
  dayId: objectId,
  dayName: z.string().min(1),
  exerciseId: objectId,
  exerciseName: z.string().min(1),
  sets: z.number().int().nonnegative(),
  reps: z.number().int().nonnegative(),
  repsUnit: z.enum(['count', 'seconds']),
  weightUnit: z.enum(['kg', 'lb']),
  weight: z.number().nonnegative(),
  notes: z.string(),
  date: z.string().refine(isDateString, 'Fecha inválida').optional(),
  completed: z.boolean(),
};

/** POST /api/progress: los campos opcionales del registro toman su valor por defecto. */
export const progressSchema = z.object({
  ...progressFields,
  repsUnit: progressFields.repsUnit.default('count'),
  weightUnit: progressFields.weightUnit.default('kg'),
  weight: progressFields.weight.default(0),
  notes: progressFields.notes.default(''),
  completed: progressFields.completed.default(false),
});

/**
 * PUT /api/progress/:id: solo los campos enviados. Sin valores por defecto: con ellos, editar las series
 * borraba las notas y el peso, y volvía a poner las unidades por defecto.
 */
export const progressUpdateSchema = z.object(progressFields).partial();
