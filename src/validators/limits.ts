import { z } from 'zod';

/**
 * Tamaños máximos de lo que escribe el usuario. Sin ellos una sola petición podía guardar megas de texto (el body
 * admite hasta 10 MB) y unas pocas cuentas podían llenar la base de datos. Son holgados: lo que la app y la IA
 * generan queda muy por debajo.
 */
export const LIMITS = {
  /** Nombres de rutina, día y ejercicio (también los que se copian al progreso). */
  name: 200,
  /** Elementos cortos: músculos, calentamiento, descanso, circuito. */
  short: 200,
  /** Cada consejo de un ejercicio. */
  tip: 500,
  /** Notas y explicaciones. */
  long: 4000,
  /** Elementos de cada lista (músculos, consejos, calentamiento, objetivos). */
  listItems: 30,
  /** Series de un ejercicio (lo mismo que acepta el temporizador de la app). */
  sets: 100,
  /** Repeticiones o segundos por serie. */
  reps: 1000,
  /** Peso en kg o lb: por encima de cualquier récord, para frenar un dato mal escrito. */
  weight: 2000,
  /** Días de una rutina: holgado para planes de varias semanas día a día. */
  days: 60,
  /** Ejercicios de un día. */
  exercisesPerDay: 50,
  /** Rutinas de una cuenta (propias y asignadas por un coach). */
  routinesPerUser: 100,
  /** Registros de progreso de una cuenta: años de entrenamiento diario. */
  progressPerUser: 20000,
} as const;

export const TOO_MANY_DAYS = `Días: máximo ${LIMITS.days}`;
export const TOO_MANY_EXERCISES = `Ejercicios por día: máximo ${LIMITS.exercisesPerDay}`;
export const TOO_MANY_ROUTINES = `Puedes tener como máximo ${LIMITS.routinesPerUser} rutinas. Borra alguna para crear otra.`;
export const CLIENT_TOO_MANY_ROUTINES = `El cliente ya tiene el máximo de ${LIMITS.routinesPerUser} rutinas.`;
export const TOO_MANY_PROGRESS = `Llegaste al máximo de ${LIMITS.progressPerUser} registros de progreso. Borra algunos antiguos para seguir registrando.`;

/** Texto con un máximo y un mensaje que dice qué campo se pasó. */
export const limitedText = (label: string, max: number) => z.string().max(max, `${label}: máximo ${max} caracteres`);

/** Lista de textos con máximo de elementos y de caracteres por elemento. */
export const limitedList = (label: string, itemMax: number = LIMITS.short) =>
  z.array(limitedText(label, itemMax)).max(LIMITS.listItems, `${label}: máximo ${LIMITS.listItems} elementos`);

/** El mensaje del primer límite superado, para mostrarlo en lugar del genérico "datos inválidos". */
export const limitIssueMessage = (issues: z.core.$ZodIssue[]): string | undefined => {
  for (const issue of issues) {
    if (issue.code === 'too_big') return issue.message;
    // En un campo que admite texto o lista, el límite superado queda dentro de la opción que encajaba.
    if (issue.code === 'invalid_union') {
      const nested = limitIssueMessage(issue.errors.flat());
      if (nested) return nested;
    }
  }
  return undefined;
};

/** Número con un máximo y un mensaje que dice qué campo se pasó. */
export const limitedNumber = (label: string, max: number) => z.number().max(max, `${label}: máximo ${max}`);
