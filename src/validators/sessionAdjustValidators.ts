import { z } from 'zod';
import { LIMITS } from './limits';

/** Zonas con molestia que la app ofrece. */
export const PAIN_AREAS = [
  'hombro',
  'codo',
  'muñeca',
  'cuello',
  'espalda baja',
  'cadera',
  'rodilla',
  'tobillo',
] as const;
/** Equipo disponible hoy (sin valor = gimnasio completo). */
export const EQUIPMENT_OPTIONS = ['casa', 'mancuernas', 'sin equipo'] as const;

export const adjustSessionSchema = z
  .object({
    minutes: z.number().int().min(10).max(180).optional(),
    pain: z.array(z.enum(PAIN_AREAS)).max(PAIN_AREAS.length).optional(),
    equipment: z.enum(EQUIPMENT_OPTIONS).optional(),
    /** Máquina o ejercicio que no se puede usar hoy. */
    busy: z.string().trim().max(80).optional(),
    note: z.string().trim().max(200).optional(),
  })
  .refine((v) => Boolean(v.minutes || v.pain?.length || v.equipment || v.busy || v.note), {
    message: 'Elige al menos un motivo para ajustar la sesión',
  });

export type AdjustSessionInput = z.infer<typeof adjustSessionSchema>;

const exerciseValuesSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.name),
  sets: z.number().int().min(1).max(LIMITS.sets),
  reps: z.number().int().min(1).max(LIMITS.reps),
  repsUnit: z.enum(['count', 'seconds']),
  weight: z.number().min(0).max(LIMITS.weight),
  weightUnit: z.enum(['kg', 'lb']),
  rest: z.string().trim().max(LIMITS.short),
  tips: z.array(z.string().trim().max(LIMITS.tip)).max(LIMITS.listItems),
  muscleGroup: z.array(z.string().trim().max(LIMITS.short)).max(LIMITS.listItems),
});

export const applySessionAdjustmentSchema = z.object({
  summary: z.string().trim().max(300),
  /** Fin del día del usuario: a partir de ahí la rutina vuelve sola a como estaba. */
  expiresAt: z.coerce.date(),
  changes: z
    .array(
      z.object({
        exerciseId: z.string().regex(/^[a-f\d]{24}$/i),
        action: z.enum(['modify', 'replace']),
        after: exerciseValuesSchema,
      })
    )
    .min(1)
    .max(LIMITS.exercisesPerDay),
});

export type ApplySessionAdjustmentInput = z.infer<typeof applySessionAdjustmentSchema>;
export type AdjustedExerciseValues = z.infer<typeof exerciseValuesSchema>;
